// Orakel tab: dice, random tables, combos (logic + views).
// ---- Dice ----
function handleQuickDie(sides){ pushLog(`W${sides}: ${rollDie(sides)}`, 'oracle', false, `W${sides}`); render(); }
function handleFormula(ctx){
  ctx = ctx || 'oracle';
  const formula = ctx==='battle' ? ui.formulaBattle : ui.formulaOracle;
  const parsed = parseFormula(formula);
  if(!parsed){ pushLog(`Ungültige Eingabe: "${formula}" (Beispiel: 2W6+1)`, ctx, ctx==='battle'); render(); return; }
  const rolls = Array.from({length:parsed.count}, ()=>rollDie(parsed.sides));
  const sum = rolls.reduce((a,b)=>a+b,0)+parsed.mod;
  const modText = parsed.mod ? (parsed.mod>0?` +${parsed.mod}`:` ${parsed.mod}`) : '';
  pushLog(`${formula}: [${rolls.join(', ')}]${modText} = ${sum}`, ctx, true, formula);
  ui.lastDice[ctx] = getActive()[ctx==='battle' ? 'battleLog' : 'log'][0];
  render();
}
function onFormulaInput(el, ctx){ if(ctx==='battle') ui.formulaBattle = el.value; else ui.formulaOracle = el.value; }
function onFormulaKeydown(e, ctx){ if(e.key==='Enter') handleFormula(ctx); }
function clearLogConfirm(ctx){ ui.confirmClear[ctx||'oracle']=true; render(); }
function clearLogCancel(ctx){ ui.confirmClear[ctx||'oracle']=false; render(); }
function clearLog(ctx){
  ctx = ctx || 'oracle';
  const field = ctx==='battle' ? 'battleLog' : 'log';
  updateActive(camp=>({...camp, [field]:[]}));
  ui.confirmClear[ctx]=false; saveState(); render();
}

// ---- Tables ----
const tableNameIndexCache = new WeakMap();
function findTableByName(name){
  const active = getActive();
  let idx = tableNameIndexCache.get(active);
  if(!idx){
    idx = new Map();
    active.tables.forEach(t=>{ const k = t.name.trim().toLowerCase(); if(!idx.has(k)) idx.set(k, t); });
    tableNameIndexCache.set(active, idx);
  }
  return idx.get(name.trim().toLowerCase());
}
function pickEntry(entries, distMode, formula){
  if(!entries.length) return {entry:null, rollInfo:''};
  if(distMode==='dist'){
    const parsed = parseFormula(formula);
    if(!parsed) return {entry: entries[Math.floor(Math.random()*entries.length)], rollInfo:''};
    const rolls = Array.from({length:parsed.count}, ()=>rollDie(parsed.sides));
    const sum = rolls.reduce((a,b)=>a+b,0) + parsed.mod;
    const match = entries.find(e=>e.range && sum>=e.range.min && sum<=e.range.max);
    return {entry: match || null, rollInfo: ` [${formula}: ${sum}]`};
  }
  return {entry: entries[Math.floor(Math.random()*entries.length)], rollInfo:''};
}
// {{…}} can be nested; the innermost ones are resolved first, so
// {{Attack {{Tomb|Tower}}|Find {{Ring|Skull}}}} works.
function resolveInlineRefs(text, depth, visited){
  if(!text) return text;
  const re = /\{\{([^{}]+)\}\}/g;
  let out = text;
  for(let pass=0; pass<20 && /\{\{[^{}]+\}\}/.test(out); pass++){
    out = out.replace(re, (whole, name)=>resolveInlineRef(name, depth, visited));
  }
  return tidyResolved(out);
}
// Chance parts that didn't happen leave nothing behind: no stray "·" separators.
function tidyResolved(text){
  return text.split('\n').map(l=>l.includes('·') ? l.split('·').map(p=>p.trim()).filter(Boolean).join(' · ') : l).join('\n');
}
function resolveInlineRef(name, depth, visited){
  if(depth>5) return '[zu tief verschachtelt]';
  // {{75%}} → roll d100 against it: "75% [W100: 23 ✔]"
  const pct = name.trim().match(/^(\d{1,3})\s*%$/);
  if(pct){
    const roll = rollDie(100);
    return `${pct[1]}% [W100: ${roll} ${roll<=parseInt(pct[1],10) ? '✔' : '✘'}]`;
  }
  // {{25%: 3d10×100 gp}} → the text with 25% chance, else nothing. Nested {{…}}
  // inside are already resolved (innermost first).
  const cond = name.trim().match(/^(\d{1,3})\s*%\s*:\s*([\s\S]*)$/);
  if(cond) return rollDie(100) <= parseInt(cond[1],10) ? cond[2].trim() : '';
  // {{2d6}} → "7", {{3d10×100}} → "1800" (unless a table has that name)
  if(!findTableByName(name)){
    const mm = name.trim().match(/^(.+?)\s*[×x*]\s*(\d+)$/i);
    const diceF = parseFormula(mm ? mm[1] : name.trim());
    if(diceF){
      let sum = diceF.mod;
      for(let i=0;i<diceF.count;i++) sum += rollDie(diceF.sides);
      if(mm) sum *= parseInt(mm[2],10);
      return String(sum);
    }
  }
  // {{@terrain: ANIMAL}} → "<table for the current terrain>: ANIMAL".
  // {{@terrain: ANIMAL | Forest}} uses Forest when no terrain is known.
  const tm = name.trim().match(/^@(?:terrain|gelände)\s*:\s*([^|]+?)\s*(?:\|\s*(.+))?$/i);
  if(tm){
    const cat = tm[1].trim(), fallback = (tm[2]||'').trim();
    const ctx = currentTerrainContext();
    const prefixes = terrainTablePrefixes(ctx);
    if(!prefixes.length && fallback) prefixes.push(fallback);
    if(!prefixes.length) return `${cat} [Gelände unbekannt — Marker auf ein Karten-Feld mit Gelände setzen oder im Orakel ein Gelände wählen]`;
    const prefix = prefixes.find(p=>findTableByName(`${p}: ${cat}`));
    if(!prefix) return `${cat} [keine Tabelle „${prefixes[0]}: ${cat}“]`;
    const table = findTableByName(`${prefix}: ${cat}`);
    if(visited.has(table.id)) return '[Zirkelverweis]';
    const nextVisited = new Set(visited);
    nextVisited.add(table.id);
    return `${cat} (${prefix}) → ${rollTableCore(table, depth+1, nextVisited).text}`;
  }
  // {{Tomb|Tower|Palace}} → one of them, picked at random (unless a table has that name)
  if(name.includes('|') && !findTableByName(name)){
    const parts = name.split('|').map(p=>p.trim());
    return parts[Math.floor(Math.random()*parts.length)];
  }
  const table = findTableByName(name.trim());
  if(!table) return `[${name.trim()} nicht gefunden]`;
  if(visited.has(table.id)) return '[Zirkelverweis]';
  const nextVisited = new Set(visited);
  nextVisited.add(table.id);
  const core = rollTableCore(table, depth+1, nextVisited);
  return core.text;
}
function rollTableCore(table, depth, visited){
  return table.mode==='aspects' ? rollAspectsCore(table, depth, visited) : rollListCore(table, depth, visited);
}
function rollListCore(table, depth, visited){
  const {entry, rollInfo} = pickEntry(table.entries, table.distMode, table.formula);
  if(!entry) return {text:`(kein Eintrag${rollInfo})`, blockLines:[], rollInfo:''};
  const nextVisited = new Set(visited);
  nextVisited.add(table.id);
  const resolvedText = resolveInlineRefs(entry.text, depth, nextVisited);
  const blockLines = [];
  (entry.links||[]).forEach(name=>{
    const linked = findTableByName(name);
    if(!linked){ blockLines.push(`↳ "${name}" nicht gefunden`); return; }
    if(nextVisited.has(linked.id)){ blockLines.push('↳ Zirkelverweis übersprungen'); return; }
    if(depth>5){ blockLines.push('↳ zu tief verschachtelt'); return; }
    const subFull = rollTableFull(linked, depth+1, nextVisited);
    blockLines.push(subFull.split('\n').map(l=>'  ↳ '+l).join('\n'));
  });
  return {text: resolvedText.trim() ? resolvedText : '(nichts)', blockLines, rollInfo};
}
function rollAspectsCore(table, depth, visited){
  if(!table.aspects || !table.aspects.length) return {text:'(keine Aspekte)', blockLines:[], rollInfo:''};
  const nextVisited = new Set(visited);
  nextVisited.add(table.id);
  const lines = [];
  table.aspects.forEach(a=>{
    const {entry, rollInfo} = pickEntry(a.options, a.distMode, a.formula);
    if(!entry){ lines.push(`${a.name}: (kein Eintrag${rollInfo})`); return; }
    const resolvedText = resolveInlineRefs(entry.text, depth, nextVisited);
    if(!resolvedText.trim() && !(entry.links||[]).length) return; // nothing found for this aspect
    const dispLines = resolvedText.split('\n');
    lines.push(`${a.name}: ${dispLines[0]}`);
    dispLines.slice(1).forEach(l=>lines.push(`  ${l}`));
    (entry.links||[]).forEach(name=>{
      const linked = findTableByName(name);
      if(!linked){ lines.push(`  ↳ "${name}" nicht gefunden`); return; }
      if(nextVisited.has(linked.id) || depth>5){ lines.push('  ↳ übersprungen'); return; }
      const subFull = rollTableFull(linked, depth+1, nextVisited);
      lines.push(subFull.split('\n').map(l=>'    ↳ '+l).join('\n'));
    });
  });
  return {text: lines.length ? lines.join('\n') : '(nichts)', blockLines: [], rollInfo:''};
}
function rollTableFull(table, depth, visited){
  const core = rollTableCore(table, depth, visited);
  if(table.mode==='aspects'){
    return [`${table.name}:`, ...core.text.split('\n').map(l=>'  '+l)].join('\n');
  }
  const dispLines = core.text.split('\n');
  const lines = [`${table.name}: ${dispLines[0]}`];
  dispLines.slice(1).forEach(l=>lines.push(`  ${l}`));
  core.blockLines.forEach(l=>lines.push(l));
  return lines.join('\n');
}
function rollOneEntry(table){ return rollTableFull(table, 0, new Set()); }
// Table and combo rolls open a pop-up with the result (and still go into the
// results list), so the page no longer jumps up to the list.
function handleRollTable(id){
  const t = getActive().tables.find(t=>t.id===id);
  if(!t) return;
  const text = rollOneEntry(t);
  pushLog(text, 'oracle', true, t.name);
  ui.rollPopup = {title:t.name, text, again:`handleRollTable('${t.id}')`};
  render();
}
function copyLogEntry(ctx, idx, evt){
  if(evt && evt.target.closest('button')) return; // bestiary buttons keep their own action
  const log = ctx==='battle' ? getActive().battleLog : getActive().log;
  const e = log[idx];
  if(e) copyText(e.title ? rollPopupBody(e.text, e.title) : e.text);
}
function closeRollPopup(){ ui.rollPopup = null; render(); }
// The log line starts with "Name: …" (aspects: "Name:" and indented lines);
// the pop-up shows the name as its heading and only the result below.
function rollPopupBody(text, name){
  const lines = text.split('\n');
  if(lines[0].startsWith(name+':')) lines[0] = lines[0].slice(name.length+1).trim();
  return lines.filter((l,i)=>i>0 || l).map(l=>l.replace(/^  /,'')).join('\n');
}
function renderRollPopup(){
  const r = ui.rollPopup;
  return `<div class="modal-overlay roll-popup-overlay" onclick="if(event.target===this) closeRollPopup()">
    <div class="roll-popup">
      <div class="row between" style="gap:8px;">
        <span class="label" style="color:var(--gold);">${escapeHtml(r.title)}</span>
        <button class="icon-btn" onclick="closeRollPopup()" aria-label="Schließen">✕</button>
      </div>
      <div class="roll-popup-text" onclick="if(!event.target.closest('button')) copyText(rollPopupBody(ui.rollPopup.text, ui.rollPopup.title))" title="Antippen = kopieren">${escapeHtml(rollPopupBody(r.text, r.title))}${bestiaryButtonsFor(r.text)}</div>
      <div class="row" style="gap:8px;">
        <button class="btn btn-raised" style="flex:1;" onclick="${r.again}">Nochmal</button>
        <button class="btn btn-gold" style="flex:1;" onclick="closeRollPopup()">OK</button>
      </div>
    </div>
  </div>`;
}
function startNewTable(){
  ui.editingTableId='new';
  ui.tableDraft={name:'', group:'', mode:'list', distMode:'equal', formula:'', entries:[], aspectsDraft:[]};
  render();
}
function cloneEntry(e){ return {id:e.id||uid(), text:e.text||'', range: e.range?{...e.range}:null, links:[...(e.links||[])]}; }
function startEditTable(id){
  const t = getActive().tables.find(t=>t.id===id);
  ui.editingTableId=id;
  ui.tableDraft={
    name:t.name, group:t.group||'', mode:t.mode||'list',
    distMode:t.distMode||'equal', formula:t.formula||'',
    entries:(t.entries||[]).map(cloneEntry),
    aspectsDraft:(t.aspects||[]).map(a=>({
      id:a.id||uid(), name:a.name, distMode:a.distMode||'equal', formula:a.formula||'',
      options:(a.options||[]).map(cloneEntry),
    })),
  };
  render();
}
function cancelEditTable(){ ui.editingTableId=null; render(); }
function onTableDraftName(el){ ui.tableDraft.name = el.value; }
function onTableDraftGroup(el){ ui.tableDraft.group = el.value; }
function setTableMode(mode){ ui.tableDraft.mode = mode; render(); }
function setTableDistMode(mode){ ui.tableDraft.distMode = mode; render(); }
function onTableFormula(el){ ui.tableDraft.formula = el.value; }
function addAspectDraft(){ ui.tableDraft.aspectsDraft.push({id:uid(), name:'', distMode:'equal', formula:'', options:[]}); render(); }
function removeAspectDraft(id){ ui.tableDraft.aspectsDraft = ui.tableDraft.aspectsDraft.filter(a=>a.id!==id); render(); }
function onAspectDraftName(id, el){ ui.tableDraft.aspectsDraft.find(a=>a.id===id).name = el.value; }
function setAspectDistMode(id, mode){ ui.tableDraft.aspectsDraft.find(a=>a.id===id).distMode = mode; render(); }
function onAspectFormula(id, el){ ui.tableDraft.aspectsDraft.find(a=>a.id===id).formula = el.value; }

function getDraftEntries(aspectId){
  if(!aspectId) return ui.tableDraft.entries;
  return ui.tableDraft.aspectsDraft.find(a=>a.id===aspectId).options;
}
function addDraftEntry(aspectId){
  getDraftEntries(aspectId).push({id:uid(), text:'', range:null, links:[]});
  render();
}
function removeDraftEntry(aspectId, entryId){
  const arr = getDraftEntries(aspectId);
  const idx = arr.findIndex(e=>e.id===entryId);
  if(idx>=0) arr.splice(idx,1);
  render();
}
function onDraftEntryText(aspectId, entryId, el){
  getDraftEntries(aspectId).find(e=>e.id===entryId).text = el.value;
}
function onDraftEntryLinks(aspectId, entryId, el){
  getDraftEntries(aspectId).find(e=>e.id===entryId).links = el.value.split(',').map(s=>s.trim()).filter(Boolean);
}
function onDraftEntryRangeMin(aspectId, entryId, el){
  const e = getDraftEntries(aspectId).find(e=>e.id===entryId);
  if(!e.range) e.range = {min:0,max:0};
  e.range.min = parseInt(el.value,10) || 0;
}
function onDraftEntryRangeMax(aspectId, entryId, el){
  const e = getDraftEntries(aspectId).find(e=>e.id===entryId);
  if(!e.range) e.range = {min:0,max:0};
  e.range.max = parseInt(el.value,10) || 0;
}

function saveTable(){
  const name = ui.tableDraft.name.trim() || 'Unbenannte Tabelle';
  const group = (ui.tableDraft.group||'').trim();
  const mode = ui.tableDraft.mode;
  let payload;
  if(mode==='aspects'){
    const aspects = ui.tableDraft.aspectsDraft.map(a=>({
      id:a.id, name:a.name.trim()||'Aspekt', distMode:a.distMode, formula:a.formula,
      options:a.options.filter(e=>e.text.trim()),
    }));
    payload = {name, group, mode, entries:[], aspects, distMode:'equal', formula:''};
  } else {
    payload = {
      name, group, mode, distMode:ui.tableDraft.distMode, formula:ui.tableDraft.formula,
      entries:ui.tableDraft.entries.filter(e=>e.text.trim()), aspects:[],
    };
  }
  updateActive(camp=>{
    const tables = [...camp.tables];
    if(ui.editingTableId==='new'){ tables.push(Object.assign({id:uid()}, payload)); }
    else{ const idx = tables.findIndex(t=>t.id===ui.editingTableId); tables[idx] = Object.assign({}, tables[idx], payload); }
    return {...camp, tables};
  });
  ui.editingTableId=null; saveState(); render();
}
function deleteTable(id){
  updateActive(camp=>({
    ...camp,
    tables: camp.tables.filter(t=>t.id!==id),
    combos: camp.combos.map(c=>({...c, tableIds:c.tableIds.filter(tid=>tid!==id)})),
  }));
  ui.editingTableId=null; saveState(); render();
}
function moveTable(id, dir){
  updateActive(camp=>{
    const arr = [...camp.tables];
    const idx = arr.findIndex(t=>t.id===id);
    if(idx===-1) return camp;
    const group = arr[idx].group||'';
    const groupIdxs = arr.map((t,i)=>({t,i})).filter(o=>(o.t.group||'')===group).map(o=>o.i);
    const posInGroup = groupIdxs.indexOf(idx);
    const newPosInGroup = posInGroup + dir;
    if(newPosInGroup<0 || newPosInGroup>=groupIdxs.length) return camp;
    const i1 = groupIdxs[posInGroup], i2 = groupIdxs[newPosInGroup];
    [arr[i1], arr[i2]] = [arr[i2], arr[i1]];
    return {...camp, tables:arr};
  });
  saveState(); render();
}
function toggleTableGroup(name){
  updateActive(camp=>{
    const collapsed = Object.assign({}, camp.collapsedGroups);
    collapsed[name] = !collapsed[name];
    return {...camp, collapsedGroups:collapsed};
  });
  saveState(); render();
}
function moveGroup(name, dir){
  updateActive(camp=>{
    const order = [...camp.groupOrder];
    const idx = order.indexOf(name);
    const newIdx = idx+dir;
    if(idx===-1 || newIdx<0 || newIdx>=order.length) return camp;
    [order[idx], order[newIdx]] = [order[newIdx], order[idx]];
    return {...camp, groupOrder:order};
  });
  saveState(); render();
}
function toggleTableSelectMode(){
  ui.tableSelectMode = !ui.tableSelectMode;
  if(!ui.tableSelectMode){ ui.selectedTableIds=[]; ui.confirmBulkDeleteTables=false; }
  render();
}
function toggleTableSelected(id){
  const i = ui.selectedTableIds.indexOf(id);
  if(i>=0) ui.selectedTableIds.splice(i,1); else ui.selectedTableIds.push(id);
  render();
}
function confirmDeleteSelectedTables(){ ui.confirmBulkDeleteTables=true; render(); }
function cancelDeleteSelectedTables(){ ui.confirmBulkDeleteTables=false; render(); }
// Select / deselect every table of a group at once (select mode).
function toggleGroupSelected(group){
  const ids = getActive().tables.filter(t=>t.group===group).map(t=>t.id);
  const allSelected = ids.every(id=>ui.selectedTableIds.includes(id));
  ui.selectedTableIds = allSelected
    ? ui.selectedTableIds.filter(id=>!ids.includes(id))
    : [...new Set([...ui.selectedTableIds, ...ids])];
  render();
}
// Delete a whole group (manage mode), with an inline confirmation.
function askDeleteTableGroup(group){ ui.confirmDeleteTableGroup = group; render(); }
function cancelDeleteTableGroup(){ ui.confirmDeleteTableGroup = null; render(); }
function deleteTableGroup(group){
  backupNow('Vor Löschen der Tabellengruppe „'+group+'“');
  const ids = new Set(getActive().tables.filter(t=>t.group===group).map(t=>t.id));
  updateActive(camp=>({
    ...camp,
    tables: camp.tables.filter(t=>!ids.has(t.id)),
    combos: camp.combos.filter(c=>c.group!==group).map(c=>({...c, tableIds:c.tableIds.filter(tid=>!ids.has(tid))})),
    groupOrder: camp.groupOrder.filter(g=>g!==group),
  }));
  ui.confirmDeleteTableGroup = null;
  ui.selectedTableIds = ui.selectedTableIds.filter(id=>!ids.has(id));
  saveState(); render();
}
function deleteSelectedTables(){
  backupNow('Vor Löschen von '+ui.selectedTableIds.length+' Tabellen');
  const ids = new Set(ui.selectedTableIds);
  updateActive(camp=>({
    ...camp,
    tables: camp.tables.filter(t=>!ids.has(t.id)),
    combos: camp.combos.map(c=>({...c, tableIds:c.tableIds.filter(tid=>!ids.has(tid))})),
  }));
  ui.selectedTableIds=[]; ui.confirmBulkDeleteTables=false; ui.tableSelectMode=false;
  saveState(); render();
}
function onBulkGroupSelect(el){ ui.bulkGroupChoice = el.value; render(); }
function onBulkGroupNewInput(el){ ui.bulkGroupNewName = el.value; }
function applyBulkGroup(){
  const ids = new Set(ui.selectedTableIds);
  const group = ui.bulkGroupChoice==='__new__' ? (ui.bulkGroupNewName||'').trim() : (ui.bulkGroupChoice||'');
  updateActive(camp=>{
    const tables = camp.tables.map(t=> ids.has(t.id) ? {...t, group} : t);
    const groupOrder = [...camp.groupOrder];
    if(group && !groupOrder.includes(group)) groupOrder.push(group);
    return {...camp, tables, groupOrder};
  });
  ui.selectedTableIds=[]; ui.tableSelectMode=false; ui.bulkGroupChoice=''; ui.bulkGroupNewName='';
  saveState(); render();
}
function startImport(){ ui.importText=''; ui.showImport=true; render(); }
function cancelImport(){ ui.showImport=false; render(); }
function onImportTextInput(el){ ui.importText = el.value; }
// Merges imported Kartei entries into an existing entry list. An entry counts
// as "the same" when title (case-insensitive) and parent match — its notes are
// refreshed from the file but play state (resolved/collapsed) is kept, so
// re-importing a file updates instead of duplicating. The file's parentId
// links are remapped to app ids; since the UI shows one nesting level only,
// deeper entries hang on their top-level ancestor.
function mergeKarteiEntries(existing, imported){
  const result = existing.map(e=>({...e}));
  const byId = {}; result.forEach(e=>{ byId[e.id]=e; });
  const byFileId = {}; imported.forEach(e=>{ byFileId[e.fileId]=e; });
  const keyOf = (title, parentId) => (parentId||'') + '|' + String(title).trim().toLowerCase();
  const index = {}; result.forEach(e=>{ index[keyOf(e.title, e.parentId)] = e; });
  const claimed = new Set();
  const appIdByFileId = {};
  function resolve(fe, visiting){
    if(appIdByFileId[fe.fileId]) return appIdByFileId[fe.fileId];
    visiting.add(fe.fileId);
    let parentId = null;
    const pfe = fe.parentFileId ? byFileId[fe.parentFileId] : null;
    if(pfe && !visiting.has(pfe.fileId)){
      parentId = resolve(pfe, visiting);
      const parent = byId[parentId];
      if(parent && parent.parentId) parentId = parent.parentId;
    }
    const key = keyOf(fe.title, parentId);
    let entry = index[key];
    if(entry && !claimed.has(entry.id)){
      entry.title = fe.title; entry.notes = fe.notes;
    } else {
      entry = {id:uid(), title:fe.title, notes:fe.notes, resolved:fe.resolved, parentId, collapsed:false};
      result.push(entry); byId[entry.id] = entry;
      if(!index[key]) index[key] = entry;
    }
    claimed.add(entry.id);
    appIdByFileId[fe.fileId] = entry.id;
    return entry.id;
  }
  imported.forEach(fe=>resolve(fe, new Set()));
  return result;
}
function runImport(){
  const result = parseJSONImport(ui.importText);
  if(result.error){ alert(result.error); return; }
  if(!result.tables.length && !result.karteien.length && !result.characters.length) return;
  backupNow('Vor Tabellen-Import');
  updateActive(camp=>{
    const tables = [...camp.tables];
    result.tables.forEach(({name, group, mode, distMode, formula, entries, aspects})=>{
      group = (group||'').trim();
      const idx = tables.findIndex(t=>t.name.trim().toLowerCase()===name.trim().toLowerCase());
      if(idx>=0) tables[idx] = Object.assign({}, tables[idx], {name, group, mode, distMode, formula, entries, aspects});
      else tables.push({id:uid(), name, group, mode, distMode, formula, entries, aspects});
    });
    const karteien = [...camp.karteien];
    const tabOrder = [...camp.tabOrder];
    result.karteien.forEach(({name, icon, hasCheckbox, entries})=>{
      const idx = karteien.findIndex(k=>k.name.trim().toLowerCase()===name.trim().toLowerCase());
      const existingEntries = idx>=0 ? karteien[idx].entries : [];
      const merged = mergeKarteiEntries(existingEntries, entries);
      if(idx>=0){
        karteien[idx] = {...karteien[idx], entries: merged};
      } else {
        const newKartei = {id:uid(), name, icon, hasCheckbox, entries: merged};
        karteien.push(newKartei);
        tabOrder.push(newKartei.id);
      }
    });
    let characters = [...camp.characters];
    let activeCharacterId = camp.activeCharacterId;
    result.characters.forEach(({name, sections})=>{
      const idx = characters.findIndex(c=>c.name.trim().toLowerCase()===name.trim().toLowerCase());
      const newSections = sections.map(s=>({
        id: uid(), name: s.name, sb: s.sb, sbAbbr: s.sbAbbr, quick: s.quick,
        fields: s.fields.map(f=>({id:uid(), name:f.name, type:f.type, value:f.value, tier: f.tier || (f.type==='counter' || f.type==='spells' ? 'surface' : 'rare'), sb: f.sb, sbAbbr: f.sbAbbr, sbCols: f.sbCols})),
      }));
      if(idx>=0){
        const existing = characters[idx];
        const mergedSections = [...existing.sections];
        newSections.forEach(ns=>{
          const sidx = mergedSections.findIndex(es=>es.name.trim().toLowerCase()===ns.name.trim().toLowerCase());
          if(sidx>=0) mergedSections[sidx] = ns;
          else mergedSections.push(ns);
        });
        characters[idx] = {...existing, sections: mergedSections};
      } else {
        const newChar = {id:uid(), name, sections:newSections};
        characters.push(newChar);
        if(!activeCharacterId) activeCharacterId = newChar.id;
      }
    });
    // Groups that are new with this import start folded, so the list stays short.
    const collapsedGroups = {...camp.collapsedGroups};
    const knownGroups = new Set(camp.tables.map(t=>t.group).filter(Boolean));
    tables.forEach(t=>{ if(t.group && !knownGroups.has(t.group)) collapsedGroups[t.group] = true; });
    return {...camp, tables, karteien, tabOrder, characters, activeCharacterId, collapsedGroups};
  });
  ui.showImport=false; saveState(); render();
}

// ---- Combos ----
function handleRollCombo(id){
  const combo = getActive().combos.find(c=>c.id===id);
  const included = combo.tableIds.map(tid=>getActive().tables.find(t=>t.id===tid)).filter(Boolean);
  if(!included.length){ pushLog(`${combo.name}: (keine Tabellen ausgewählt — Kombi bearbeiten)`); render(); return; }
  const text = `${combo.name}:\n${included.map(rollOneEntry).join('\n')}`;
  pushLog(text, 'oracle', true, combo.name);
  ui.rollPopup = {title:combo.name, text, again:`handleRollCombo('${combo.id}')`};
  render();
}
function startNewCombo(){ ui.editingComboId='new'; ui.comboDraft={name:'', tableIds:[], group:''}; render(); }
function startEditCombo(id){
  const c = getActive().combos.find(c=>c.id===id);
  ui.editingComboId=id; ui.comboDraft={name:c.name, tableIds:[...c.tableIds], group:c.group||''};
  render();
}
function cancelEditCombo(){ ui.editingComboId=null; render(); }
function onComboDraftName(el){ ui.comboDraft.name = el.value; }
function onComboDraftGroup(el){ ui.comboDraft.group = el.value; }
function toggleComboTable(tid){
  const idx = ui.comboDraft.tableIds.indexOf(tid);
  if(idx>=0) ui.comboDraft.tableIds.splice(idx,1); else ui.comboDraft.tableIds.push(tid);
  render();
}
function saveCombo(){
  const name = ui.comboDraft.name.trim() || 'Unbenannte Kombi';
  updateActive(camp=>{
    const combos = [...camp.combos];
    const group = (ui.comboDraft.group||'').trim();
    if(ui.editingComboId==='new'){ combos.push({id:uid(), name, tableIds:ui.comboDraft.tableIds, group, fav:false}); }
    else{ const idx = combos.findIndex(c=>c.id===ui.editingComboId); combos[idx] = {...combos[idx], name, tableIds:ui.comboDraft.tableIds, group}; }
    const groupOrder = [...camp.groupOrder];
    if(group && !groupOrder.includes(group)) groupOrder.push(group);
    return {...camp, combos, groupOrder};
  });
  ui.editingComboId=null; saveState(); render();
}
function deleteCombo(id){
  updateActive(camp=>({...camp, combos: camp.combos.filter(c=>c.id!==id)}));
  ui.editingComboId=null; saveState(); render();
}

// Result cards, newest first: the rolled table as heading, the result below,
// time at the bottom. Tap = copy.
function renderLogCards(ctx, log){
  if(log.length===0) return `<p class="small-muted" style="text-align:center;padding:12px 0;">Noch nichts gewürfelt. Ergebnisse erscheinen hier, neuestes zuerst.</p>`;
  return log.map((entry, idx)=>{
    const body = entry.title ? rollPopupBody(entry.text, entry.title) : entry.text;
    return `<div class="log-card ${idx===0?'latest':''}" onclick="copyLogEntry('${ctx}',${idx},event)" title="Antippen = kopieren">
      ${entry.title ? `<div class="log-card-title">${escapeHtml(entry.title)}</div>` : ''}
      <div class="log-card-body">${body.split('\n').map(l=>l.trim() ? `<div>${escapeHtml(l)}</div>` : '').join('')}${idx<30 ? bestiaryButtonsFor(entry.text) : ''}</div>
      <div class="log-card-time">${entry.time}</div>
    </div>`;
  }).join('');
}
function renderLogClearControls(ctx, log){
  if(!log.length) return '';
  return ui.confirmClear[ctx]
    ? `<div class="row" style="gap:6px;">
         <button class="btn" style="background:var(--wax);color:var(--text);padding:4px 8px;font-size:12px;" onclick="clearLog('${ctx}')">Leeren</button>
         <button class="btn" style="background:var(--panel-raised);color:var(--text-muted);padding:4px 8px;font-size:12px;" onclick="clearLogCancel('${ctx}')">Abbrechen</button>
       </div>`
    : `<button class="icon-btn" onclick="clearLogConfirm('${ctx}')" title="Verlauf leeren">↺</button>`;
}
function renderResultsPanel(spanClass, ctx, foldKey){
  ctx = ctx || 'oracle';
  const active = getActive();
  const log = ctx==='battle' ? active.battleLog : active.log;
  // In the battle tab the log stays short (about two entries, scrollable) so party and enemies sit higher.
  const logHtml = log.length
    ? `<div id="results-log-scroll-${ctx}" style="display:flex;flex-direction:column;gap:8px;max-height:${ctx==='battle' ? 120 : 360}px;overflow-y:auto;">${renderLogCards(ctx, log)}</div>`
    : renderLogCards(ctx, log);
  if(foldKey && isFolded(foldKey, true)) return `<div class="panel ${spanClass||''}">${foldHeader(foldKey, true, 'Ergebnisse', log.length ? String(log.length) : '')}</div>`;
  return `<div class="panel ${spanClass||''}">
    <div class="row between">${foldKey ? foldHeader(foldKey, true, 'Ergebnisse') : '<span class="label">Ergebnisse</span>'}${renderLogClearControls(ctx, log)}</div>
    ${logHtml}
  </div>`;
}
// PC: the oracle docked on the left – the table list, and next to it the
// dice with every result right below them.
function renderOracleDock(){
  const active = getActive();
  const formulaVal = ui.formulaOracle;
  return `<div class="desk-col dock-tables">${renderTablesHead('desk-hd dock-tables-hd')}<div class="desk-scroll" data-keep-scroll="dock-tables">${renderTablesBlock(true)}</div></div>
  <div class="desk-col dock-results">
    <div class="desk-hd"><span class="label" style="color:var(--gold);">Würfeln &amp; Ergebnisse</span>${renderLogClearControls('oracle', active.log)}</div>
    <div class="dock-dice">
      <div class="dock-dice-row">${active.oracleDice.map(d=>`<button class="die-btn" onclick="handleOracleRoll('${d.id}','oracle')">${escapeHtml(d.name)}</button>`).join('')}</div>
      <div class="row" style="gap:6px;">
        <input type="text" value="${escapeHtml(formulaVal)}" placeholder="z.B. 2W6+1" oninput="onFormulaInput(this,'oracle')" onkeydown="onFormulaKeydown(event,'oracle')" style="flex:1;min-width:0;">
        <button class="btn btn-gold" onclick="handleFormula('oracle')">Würfeln</button>
      </div>
    </div>
    ${renderPositionPanel('desk-position')}
    <div class="desk-scroll dock-log" data-keep-scroll="dock-log">${renderLogCards('oracle', active.log)}</div>
  </div>`;
}

function handleOracleRoll(id, ctx){
  ctx = ctx || 'oracle';
  const active = getActive();
  const dice = ctx==='battle' ? active.battleDice : active.oracleDice;
  const die = dice.find(d=>d.id===id);
  if(!die) return;
  const parsed = parseFormula(die.formula);
  if(!parsed){ pushLog(`${die.name}: ungültige Formel "${die.formula}"`, ctx, ctx==='battle'); render(); return; }
  const rolls = Array.from({length:parsed.count}, ()=>rollDie(parsed.sides));
  const sum = rolls.reduce((a,b)=>a+b,0) + parsed.mod;
  const modText = parsed.mod ? (parsed.mod>0?` +${parsed.mod}`:` ${parsed.mod}`) : '';
  pushLog(`${die.name}: [${rolls.join(', ')}]${modText} = ${sum}`, ctx, true, die.name);
  ui.lastDice[ctx] = getActive()[ctx==='battle' ? 'battleLog' : 'log'][0];
  render();
}
// Panels that can be folded; the choice is remembered on this device.
function isFolded(key, def){ return key in ui.folds ? ui.folds[key] : !!def; }
function toggleFold(key, def){
  ui.folds = {...ui.folds, [key]: !isFolded(key, def)};
  try{ localStorage.setItem('solorpg-folds', JSON.stringify(ui.folds)); }catch(e){}
  render();
}
function foldHeader(key, def, label, extra){
  const folded = isFolded(key, def);
  return `<button class="fold-head" onclick="toggleFold('${key}',${!!def})"><span class="label">${folded?'▶':'▼'} ${label}</span>${extra ? `<span class="small-muted fold-extra">${extra}</span>` : ''}</button>`;
}
function renderDiceRollerPanel(ctx, foldKey){
  ctx = ctx || 'oracle';
  const active = getActive();
  const dice = ctx==='battle' ? active.battleDice : active.oracleDice;
  const formulaVal = ctx==='battle' ? ui.formulaBattle : ui.formulaOracle;
  if(foldKey && isFolded(foldKey)) return `<div class="panel">${foldHeader(foldKey, false, 'Würfeln')}</div>`;
  const last = ui.lastDice[ctx];
  return `<div class="panel">
    ${foldKey ? foldHeader(foldKey, false, 'Würfeln') : '<span class="label">Würfeln</span>'}
    <div class="grid-dice">
      ${dice.map(d=>`<button class="die-btn" onclick="handleOracleRoll('${d.id}','${ctx}')">${escapeHtml(d.name)}</button>`).join('')}
    </div>
    ${last ? `<div class="log-entry latest"><span class="log-time">${last.time}</span><span class="log-text">${escapeHtml(last.text)}</span></div>` : ''}
    <div class="row">
      <input type="text" value="${escapeHtml(formulaVal)}" placeholder="z.B. 2W6+1" oninput="onFormulaInput(this,'${ctx}')" onkeydown="onFormulaKeydown(event,'${ctx}')" style="flex:1;">
      <button class="btn btn-gold" onclick="handleFormula('${ctx}')">Würfeln</button>
    </div>
  </div>`;
}

// ---- Position (terrain for {{@terrain: …}} tables, area encounter) ----
function setTerrainOverride(v){
  updateActive(camp=>({...camp, terrainOverride: v || null}));
  saveState(); render();
}
function findAreaTable(node){
  return getActive().areasEnabled && node && node.area ? findTableByName(node.area) : null;
}
function rollAreaEncounter(){
  // The area always comes from the 📍 hex, even if the terrain is overridden.
  const ctx = currentTerrainContext(true);
  const table = findAreaTable(ctx && ctx.node);
  if(!table) return;
  handleRollTable(table.id);
}
// Does any table use {{@terrain: …}}? Cached per campaign state.
const terrainRefCache = new WeakMap();
function tablesUseTerrainRefs(active){
  if(!terrainRefCache.has(active)){
    terrainRefCache.set(active, active.tables.some(t=>
      (t.entries||[]).some(e=>(e.text||'').includes('{{@terrain')) ||
      (t.aspects||[]).some(a=>(a.options||[]).some(e=>(e.text||'').includes('{{@terrain')))));
  }
  return terrainRefCache.get(active);
}
// Only shown when it matters: some table uses {{@terrain: …}}, or the 📍 hex
// has an area to roll. Nothing location-dependent otherwise.
function renderPositionPanel(foldKey){
  const active = getActive();
  const ov = active.terrainOverride || '';
  const mapCtx = currentTerrainContext(true);
  const usesTerrain = tablesUseTerrainRefs(active);
  if(!usesTerrain && !findAreaTable(mapCtx && mapCtx.node)) return '';
  const autoLabel = mapCtx && mapCtx.node
    ? `Karte: Feld ${mapCtx.node.num}${terrainContextLabel(mapCtx) ? ' · '+terrainContextLabel(mapCtx) : ' · (kein Gelände)'}`
    : 'Karte: kein Marker gesetzt';
  const opt = (v, label) => `<option value="${v}" ${ov===v?'selected':''}>${escapeHtml(label)}</option>`;
  const options = opt('', 'Automatisch — '+autoLabel)
    + opt('__fixed', 'Aus — feste Gelände der Tabellen (nicht ortsabhängig)')
    + `<optgroup label="Gelände">${TERRAINS.map(t=>opt(t.id, t.label)).join('')}</optgroup>`
    + `<optgroup label="Siedlung">${SETTLEMENTS.map(s=>opt(s.id, s.label)+opt(s.id+':coastal', s.label+' (Coastal)')+opt(s.id+':desert', s.label+' (Desert)')).join('')}</optgroup>`;
  const areaTable = findAreaTable(mapCtx && mapCtx.node);
  const summary = ov==='__fixed' ? 'aus' : ov ? (parseTerrainOverride(ov) ? terrainContextLabel(parseTerrainOverride(ov)) : '') : (mapCtx && mapCtx.node ? `Marker ${mapCtx.node.num || mapCtx.node.name}${terrainContextLabel(mapCtx) ? ' · '+terrainContextLabel(mapCtx) : ''}` : 'kein Marker');
  if(foldKey && isFolded(foldKey, true)) return `<div class="panel">${foldHeader(foldKey, true, 'Position', summary)}</div>`;
  return `<div class="panel">
    ${foldKey ? foldHeader(foldKey, true, 'Position', summary) : '<span class="label">Position</span>'}
    ${usesTerrain ? `<select onchange="setTerrainOverride(this.value)" style="width:100%;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:8px 10px;font-size:14px;">${options}</select>` : ''}
    ${areaTable
      ? `<button class="btn btn-gold" onclick="rollAreaEncounter()">Begegnung: ${escapeHtml(areaTable.name)}</button>`
      : `<p class="small-muted" style="margin:0;">Tabellen mit <code style="color:var(--gold);">{{@terrain: ANIMAL}}</code> würfeln auf der Tabelle dieses Geländes.${active.areasEnabled ? ' Gibst du dem Marker-Feld ein Gebiet (Karte → Feld bearbeiten), erscheint hier ein Begegnungs-Knopf.' : ''}</p>`}
  </div>`;
}
// Helper tables that are only rolled from other tables (terrain sub-tables
// like "Hills: ANIMAL 1", special encounters like "Special: Army Ants").
// Hidden from the list while playing; search and edit mode still show them.
function isHelperTable(name){ return /: [A-Z][A-Z ]*( \d+)?$/.test(name) || /^Special: /.test(name); }
function onTableQuery(el){
  ui.tableQuery = el.value;
  const box = document.getElementById('table-list');
  if(box) box.innerHTML = renderTableListHtml();
}
function clearTableQuery(){ ui.tableQuery = ''; render(); }
// Combination row (also used for ★ combinations at the top of the table list).
function renderComboRow(c){
  return `<div class="row" style="gap:8px;">
    <button class="fav-btn ${c.fav?'on':''}" onclick="toggleComboFav('${c.id}')" title="${c.fav?'Nicht mehr oben anzeigen':'Oben anzeigen'}" aria-label="Favorit">${c.fav?'★':'☆'}</button>
    <button class="table-row row between" style="flex:1;color:var(--text);text-align:left;" onclick="handleRollCombo('${c.id}')" title="Kombination: würfelt ${c.tableIds.length} Tabellen auf einmal">
      <span>${escapeHtml(c.name)}</span><span class="small-muted combo-badge">Kombi · ${c.tableIds.length}</span>
    </button>
    ${ui.managing ? `<span class="row row-tools"><button class="icon-btn raised" onclick="startEditCombo('${c.id}')">✎</button></span>` : ''}
  </div>`;
}
function toggleComboFav(id){
  updateActive(camp=>({...camp, combos: camp.combos.map(c=>c.id===id ? {...c, fav:!c.fav} : c)}));
  saveState(); render();
}
function setTableChip(val){
  ui.tableChip = ui.tableChip===val ? null : val;
  try{ localStorage.setItem('solorpg-table-chip', ui.tableChip||''); }catch(e){}
  const box = document.getElementById('table-list');
  if(box) box.innerHTML = renderTableListHtml(); else render();
  const on = document.querySelector('.g-chip.on');
  if(on) on.scrollIntoView({inline:'nearest', block:'nearest'});
}
function toggleTableFav(id){
  updateActive(camp=>({...camp, tables: camp.tables.map(t=>t.id===id ? {...t, fav:!t.fav} : t)}));
  saveState();
  const box = document.getElementById('table-list');
  if(box) box.innerHTML = renderTableListHtml(); else render();
}
function renderTableListHtml(){
  const active = getActive();
  const renderTableRow = (t, idxInGroup, groupLen, noMove) => {
    const selected = ui.selectedTableIds.includes(t.id);
    return `
    <div class="row" style="gap:8px;">
      ${ui.tableSelectMode ? `<input type="checkbox" ${selected?'checked':''} onchange="toggleTableSelected('${t.id}')" style="width:20px;height:20px;flex-shrink:0;">` : ''}
      ${ui.tableSelectMode ? '' : `<button class="fav-btn ${t.fav?'on':''}" onclick="toggleTableFav('${t.id}')" title="${t.fav?'Nicht mehr oben anzeigen':'Oben anzeigen'}" aria-label="Favorit">${t.fav?'★':'☆'}</button>`}
      <button class="table-row row between" style="flex:1;color:var(--text);text-align:left;${selected?'border-color:var(--gold);background:var(--gold-dim);':''}" onclick="${ui.tableSelectMode?`toggleTableSelected('${t.id}')`:`handleRollTable('${t.id}')`}">
        <span>${escapeHtml(t.name)}</span><span class="small-muted" style="font-family:ui-monospace,monospace;">${t.mode==='aspects' ? `${(t.aspects||[]).length} Aspekte` : `${t.entries.length} Einträge`}</span>
      </button>
      ${(ui.managing && !ui.tableSelectMode) ? `<span class="row row-tools" style="gap:4px;">${noMove ? '' : `<button class="icon-btn raised" style="${idxInGroup===0?'opacity:0.3;':''}" ${idxInGroup===0?'disabled':''} onclick="moveTable('${t.id}',-1)">↑</button>
      <button class="icon-btn raised" style="${idxInGroup===groupLen-1?'opacity:0.3;':''}" ${idxInGroup===groupLen-1?'disabled':''} onclick="moveTable('${t.id}',1)">↓</button>`}
      <button class="icon-btn raised" onclick="startEditTable('${t.id}')">✎</button></span>` : ''}
    </div>`;
  };
  const q = (ui.tableQuery||'').trim().toLowerCase();
  if(q){
    const hits = active.tables.filter(t=>t.name.toLowerCase().includes(q));
    const comboHits = active.combos.filter(c=>c.name.toLowerCase().includes(q));
    if(!hits.length && !comboHits.length) return `<p class="small-muted" style="margin:0;">Keine Tabelle gefunden.</p>`;
    const shown = hits.slice(0, 60);
    return comboHits.map(renderComboRow).join('') + shown.map((t,idx)=>renderTableRow(t, idx, shown.length, true)).join('')
      + (hits.length>shown.length ? `<p class="small-muted" style="margin:0;">… und ${hits.length-shown.length} weitere – Suche genauer eingrenzen.</p>` : '');
  }
  // While playing, helper tables stay out of the list.
  const visible = (ui.managing || ui.tableSelectMode) ? active.tables : active.tables.filter(t=>!isHelperTable(t.name));
  const hiddenCount = active.tables.length - visible.length;
  // Combinations sit in the list like tables: in their group, first in it.
  // Select mode is for tables only.
  const combos = ui.tableSelectMode ? [] : active.combos;
  const inGroup = g => combos.filter(c=>(c.group||'')===g && !c.fav).map(renderComboRow).join('')
    + visible.filter(t=>(t.group||'')===g && !t.fav).map((t,idx,arr)=>renderTableRow(t, idx, arr.length)).join('');
  const groupCount = g => combos.filter(c=>(c.group||'')===g && !c.fav).length + visible.filter(t=>t.group===g && !t.fav).length;
  // Favourites (★) sit at the very top, outside their group – visible even when it is folded.
  const favs = visible.filter(t=>t.fav);
  const groupNames = active.groupOrder.filter(g=>groupCount(g)>0);
  let html = combos.filter(c=>c.fav).map(renderComboRow).join('')
    + favs.map((t,idx)=>renderTableRow(t, idx, favs.length, true)).join('')
    + inGroup('');
  const hiddenNote = hiddenCount ? `<p class="small-muted" style="margin:6px 0 0;">${hiddenCount} Untertabellen (z.B. „Hills: ANIMAL 1“, „Special: …“) ausgeblendet – die Suche findet sie, im Bearbeiten-Modus erscheinen sie wieder.</p>` : '';
  // Phone, while playing: groups are chips in one row: [Alle] [Dungeon] [Triple O] …
  // One group (or all) is shown below the favourites. On the PC (docked oracle)
  // and in edit mode the groups are foldable sections instead.
  if(!ui.managing && !ui.tableSelectMode && !isDesk()){
    const sel = ui.tableChip==='__all' || groupNames.includes(ui.tableChip) ? ui.tableChip : null;
    const chip = (val, label, n) => `<button class="g-chip ${sel===val?'on':''}" onclick="setTableChip(${jsStr(val)})">${escapeHtml(label)}${n!=null ? `<small>${n}</small>` : ''}</button>`;
    const chips = groupNames.length ? `<div class="g-chips">${chip('__all','Alle')}${groupNames.map(g=>chip(g, g, groupCount(g))).join('')}</div>` : '';
    const groupBlock = g => `<div class="g-sep">${escapeHtml(g)}</div>` + inGroup(g);
    const shown = sel==='__all' ? groupNames.map(groupBlock).join('') : sel ? groupBlock(sel) : '';
    return chips + html + shown + hiddenNote;
  }
  html += groupNames.map((g,gIdx)=>{
    const members = visible.filter(t=>t.group===g && !t.fav);
    const collapsed = !!active.collapsedGroups[g];
    const nSel = members.filter(t=>ui.selectedTableIds.includes(t.id)).length;
    const groupCheck = ui.tableSelectMode
      ? `<input type="checkbox" ${nSel===members.length?'checked':''} title="Alle ${members.length} Tabellen dieser Gruppe auswählen" onchange="toggleGroupSelected(${jsStr(g)})" style="width:20px;height:20px;flex-shrink:0;">`
      : '';
    const confirming = ui.confirmDeleteTableGroup===g;
    return `<div class="table-group">
      <div class="row between group-head" style="gap:8px;">
        ${groupCheck}
        <button class="row" style="flex:1;min-width:0;background:none;border:none;color:var(--text);padding:4px 2px;cursor:pointer;gap:6px;" onclick="toggleTableGroup(${jsStr(g)})">
          <span class="label" style="color:var(--gold);">${collapsed?'▶':'▼'} ${escapeHtml(g)}</span>
          <span class="small-muted">${ui.tableSelectMode && nSel ? nSel+' / ' : ''}${groupCount(g)}</span>
        </button>
        ${ui.managing && !ui.tableSelectMode ? `<div class="row row-tools" style="gap:4px;">
          <button class="icon-btn raised" style="${gIdx===0?'opacity:0.3;':''}" ${gIdx===0?'disabled':''} onclick="moveGroup(${jsStr(g)},-1)">↑</button>
          <button class="icon-btn raised" style="${gIdx===groupNames.length-1?'opacity:0.3;':''}" ${gIdx===groupNames.length-1?'disabled':''} onclick="moveGroup(${jsStr(g)},1)">↓</button>
          <button class="icon-btn raised" style="color:var(--wax);" title="Ganze Gruppe löschen" onclick="askDeleteTableGroup(${jsStr(g)})">${icon('trash-2',17)}</button>
        </div>` : ''}
      </div>
      ${confirming ? `<div class="row wrap" style="gap:6px;padding:4px 0 6px;">
        <span class="small-muted" style="flex:1;min-width:160px;">Alle ${groupCount(g)} Tabellen/Kombis in „${escapeHtml(g)}“ löschen? (Vorher wird automatisch gesichert.)</span>
        <button class="btn" style="background:var(--wax);color:var(--text);padding:6px 10px;font-size:12px;" onclick="deleteTableGroup(${jsStr(g)})">Gruppe löschen</button>
        <button class="btn btn-raised" style="padding:6px 10px;font-size:12px;" onclick="cancelDeleteTableGroup()">Abbrechen</button>
      </div>` : ''}
      ${collapsed ? '' : `<div class="table-rows">${inGroup(g)}</div>`}
    </div>`;
  }).join('');
  return html + hiddenNote;
}
// Heading of the table list, with the tools of edit mode.
function renderTablesHead(cls){
  const active = getActive();
  return `<div class="row between ${cls||''}"><span class="label">Tabellen</span>
    ${ui.managing ? `<div class="row" style="gap:6px;">
      <button class="btn ${ui.tableSelectMode?'btn-gold':'btn-raised'}" style="padding:4px 8px;font-size:12px;" onclick="toggleTableSelectMode()">${ui.tableSelectMode?'✕ Auswahl beenden':'Auswählen'}</button>
      <button class="btn btn-raised" style="padding:4px 8px;font-size:12px;" onclick="startImport()">Import</button>
      ${active.tables.length ? `<button class="btn btn-raised" style="padding:4px 8px;font-size:12px;" onclick="startNewCombo()" title="Neue Kombination: würfelt mehrere Tabellen auf einmal">+ Kombi</button>` : ''}
      <button class="btn btn-gold" style="padding:4px 8px;font-size:12px;" onclick="startNewTable()">+ Neu</button>
    </div>` : ''}</div>`;
}
// Table list with its search and edit tools (Orakel tab, and the docked oracle on the PC).
function renderTablesBlock(withoutHead){
  const active = getActive();
  let html = withoutHead ? '' : renderTablesHead();
  if(active.tables.length===0){
    html += `<div class="empty"><span>Noch keine Tabellen angelegt.</span>
      <button class="btn btn-raised" onclick="startNewTable()">+ Erste Tabelle anlegen</button></div>`;
  } else {
    if(ui.tableSelectMode && ui.selectedTableIds.length>0){
      html += `<div class="panel" style="background:var(--panel-raised);gap:8px;">
        <span class="small-muted">${ui.selectedTableIds.length} ausgewählt</span>
        <div class="row wrap" style="gap:8px;align-items:center;">
          <select onchange="onBulkGroupSelect(this)" style="flex:1;">
            <option value="" ${!ui.bulkGroupChoice?'selected':''}>Gruppe entfernen</option>
            ${active.groupOrder.map(g=>`<option value="${escapeHtml(g)}" ${ui.bulkGroupChoice===g?'selected':''}>${escapeHtml(g)}</option>`).join('')}
            <option value="__new__" ${ui.bulkGroupChoice==='__new__'?'selected':''}>+ Neue Gruppe…</option>
          </select>
          ${ui.bulkGroupChoice==='__new__' ? `<input type="text" placeholder="Name der neuen Gruppe" value="${escapeHtml(ui.bulkGroupNewName||'')}" oninput="onBulkGroupNewInput(this)" style="flex:1;">` : ''}
          <button class="btn btn-gold" style="padding:6px 10px;font-size:12px;" onclick="applyBulkGroup()">→ Verschieben</button>
        </div>
        <div class="row" style="gap:8px;">
          ${ui.confirmBulkDeleteTables ? `
            <button class="btn" style="background:var(--wax);color:var(--text);padding:6px 10px;font-size:12px;" onclick="deleteSelectedTables()">Wirklich löschen (${ui.selectedTableIds.length})</button>
            <button class="btn btn-raised" style="padding:6px 10px;font-size:12px;" onclick="cancelDeleteSelectedTables()">Abbrechen</button>
          ` : `<button class="btn btn-outline-wax" style="padding:6px 10px;font-size:12px;" onclick="confirmDeleteSelectedTables()">Ausgewählte löschen</button>`}
        </div>
      </div>`;
    }
    html += `<div class="row table-search" style="gap:6px;margin:2px 0 4px;">
      <input type="search" value="${escapeHtml(ui.tableQuery||'')}" placeholder="Tabelle suchen…" oninput="onTableQuery(this)" style="flex:1;min-width:0;">
      ${ui.tableQuery ? `<button class="icon-btn raised" title="Suche leeren" onclick="clearTableQuery()">✕</button>` : ''}
    </div>
    <div id="table-list">${renderTableListHtml()}</div>`;
  }
  if(ui.managing && active.tables.length>0){
    html += `<p class="small-muted">Tipp: Ein Eintrag mehrfach eintragen erhöht seine Wahrscheinlichkeit (im Modus „Gleich wahrscheinlich"). <code style="color:var(--gold);">{{Tabelle}}</code> im Text setzt einen Wurf inline ein, <code style="color:var(--gold);">{{A|B|C}}</code> wählt zufällig eins davon, <code style="color:var(--gold);">{{25%: Text}}</code> zeigt den Text mit 25 % Chance, „Verknüpfte Tabellen" hängt einen kompletten Zusatz-Wurf an.</p>`;
  }
  return html;
}
function renderDiceTab(){
  const active = getActive();
  // Order: dice, tables, combinations; position and results come last, folded by default.
  let html = `<div class="grid-cards">`;
  html += renderDiceRollerPanel('oracle', 'oracle-dice');

  html += `<div class="panel">${renderTablesBlock()}</div>`;
  html += renderPositionPanel('oracle-position');
  html += renderResultsPanel('span-all', 'oracle', 'oracle-results');
  html += `</div>`;
  return html;
}

function triggerTableImport(){ document.getElementById('file-import-tables').click(); }
function handleTableImportFile(input){
  const files = Array.from(input.files || []);
  if(!files.length) return;
  const readers = files.map(file => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try{
        const parsed = JSON.parse(reader.result);
        resolve(Array.isArray(parsed) ? parsed : [parsed]);
      }catch(e){
        resolve([]);
      }
    };
    reader.onerror = () => resolve([]);
    reader.readAsText(file);
  }));
  Promise.all(readers).then(results=>{
    const combined = [].concat(...results);
    ui.importText = JSON.stringify(combined, null, 2);
    render();
  });
  input.value = '';
}

function renderImportModal(){
  return `<div class="modal-overlay"><div class="modal-sheet">
    <div class="row between"><span class="label" style="color:var(--gold);">Tabellen, Karteien &amp; Charaktere importieren (JSON)</span>
      <button class="icon-btn" onclick="cancelImport()">✕</button></div>
    <p class="small-muted">Ein JSON-Array von Tabellen, Karteien und/oder Charakteren einfügen oder als Datei(en) auswählen — landen in der aktuellen Kampagne. Gibt es bereits eine Tabelle/Kartei/Charakter mit demselben Namen, werden Tabellen ersetzt, Karteien um neue Einträge ergänzt, bei Charakteren neue Bereiche hinzugefügt und gleichnamige Bereiche ersetzt. <code style="color:var(--gold);">{{Tabellenname}}</code> im Text setzt inline einen Wurf aus einer anderen Tabelle ein, <code style="color:var(--gold);">"links"</code> hängt einen kompletten Zusatz-Wurf an. Eine Kartei erkennt der Import an Einträgen mit <code style="color:var(--gold);">"title"</code>/<code style="color:var(--gold);">"notes"</code>, ein Charakter an <code style="color:var(--gold);">"sections"</code> mit <code style="color:var(--gold);">"fields"</code> (Typen: number, counter, text, list, status, table, slots; optional <code style="color:var(--gold);">"tier"</code>: surface / scene / rare für die Kurzansicht).</p>
    <button class="btn btn-raised" onclick="triggerTableImport()">Datei(en) auswählen (.json)</button>
    <textarea rows="16" placeholder='[
  {
    "name": "Zufallsbegegnung",
    "mode": "list",
    "distMode": "equal",
    "entries": [
      { "text": "Goblin-Trupp", "links": ["Goblinausrüstung"] },
      { "text": "Ein Händler bietet {{Handelsware}} an." }
    ]
  },
  {
    "name": "2W6 Encounter",
    "mode": "list",
    "distMode": "dist",
    "formula": "2d6",
    "entries": [
      { "text": "Nichts passiert", "range": {"min":2,"max":6} },
      { "text": "Räuberbande", "range": {"min":10,"max":12} }
    ]
  }
]' oninput="onImportTextInput(this)" style="font-family:ui-monospace,monospace;">${escapeHtml(ui.importText)}</textarea>
    <button class="btn btn-gold" onclick="runImport()">✓ Importieren</button>
  </div></div>`;
}

function renderEntryRow(aspectId, entry, distMode){
  const aspAttr = aspectId || '';
  const rangeInputs = distMode==='dist' ? `
    <div class="row" style="gap:4px;">
      <input type="number" value="${entry.range?entry.range.min:''}" placeholder="von" oninput="onDraftEntryRangeMin('${aspAttr}','${entry.id}',this)" onchange="render()" style="width:56px;">
      <span class="small-muted">–</span>
      <input type="number" value="${entry.range?entry.range.max:''}" placeholder="bis" oninput="onDraftEntryRangeMax('${aspAttr}','${entry.id}',this)" onchange="render()" style="width:56px;">
    </div>` : '';
  return `<div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;">
    <div class="row" style="align-items:flex-start;">
      ${rangeInputs}
      <textarea rows="2" placeholder="Text, ggf. mehrzeilig — {{Tabelle}} setzt inline ein" oninput="onDraftEntryText('${aspAttr}','${entry.id}',this)" style="flex:1;font-family:ui-monospace,monospace;">${escapeHtml(entry.text)}</textarea>
      <button class="x-btn" onclick="removeDraftEntry('${aspAttr}','${entry.id}')">✕</button>
    </div>
    <input type="text" value="${escapeHtml((entry.links||[]).join(', '))}" placeholder="Verknüpfte Tabellen, kommagetrennt (hängt komplette Zusatz-Würfe an)" oninput="onDraftEntryLinks('${aspAttr}','${entry.id}',this)" style="font-size:12px;">
  </div>`;
}

function renderDistControls(aspectId, distMode, formula, entries){
  const aspAttr = aspectId || '';
  const setModeFn = aspectId ? `setAspectDistMode('${aspectId}',` : `setTableDistMode(`;
  const formulaFn = aspectId ? `onAspectFormula('${aspectId}',this)` : `onTableFormula(this)`;
  let coverage = '';
  if(distMode==='dist' && formula){
    const check = checkCoverage(entries, formula);
    if(!check){
      coverage = `<p class="small-muted" style="color:var(--wax);">Ungültige Formel.</p>`;
    } else if(check.gaps.length===0 && check.dupes.length===0){
      coverage = `<p class="small-muted" style="color:var(--gold);">✓ Abdeckung vollständig (${check.range.min}–${check.range.max})</p>`;
    } else {
      const parts = [];
      if(check.gaps.length) parts.push(`Lücke bei ${check.gaps.join(', ')}`);
      if(check.dupes.length) parts.push(`Überschneidung bei ${check.dupes.join(', ')}`);
      coverage = `<p class="small-muted" style="color:var(--wax);">${parts.join(' · ')}</p>`;
    }
  }
  return `
    <div class="mode-toggle">
      <button style="background:${distMode==='equal'?'var(--gold)':'transparent'};color:${distMode==='equal'?'var(--bg)':'var(--text-muted)'};" onclick="${setModeFn}'equal')">Gleich wahrscheinlich</button>
      <button style="background:${distMode==='dist'?'var(--gold)':'transparent'};color:${distMode==='dist'?'var(--bg)':'var(--text-muted)'};" onclick="${setModeFn}'dist')">Verteilung</button>
    </div>
    ${distMode==='dist' ? `<input type="text" value="${escapeHtml(formula)}" placeholder="Würfelformel, z.B. 2W6, 3W7+1" oninput="${formulaFn}" onchange="render()">${coverage}` : ''}
  `;
}

function renderTableModal(){
  const isNew = ui.editingTableId==='new';
  const mode = ui.tableDraft.mode;
  const modeToggle = `<div class="mode-toggle">
    <button style="background:${mode==='list'?'var(--gold)':'transparent'};color:${mode==='list'?'var(--bg)':'var(--text-muted)'};" onclick="setTableMode('list')">Einfache Liste</button>
    <button style="background:${mode==='aspects'?'var(--gold)':'transparent'};color:${mode==='aspects'?'var(--bg)':'var(--text-muted)'};" onclick="setTableMode('aspects')">Mehrere Aspekte</button>
  </div>`;
  let body;
  if(mode==='list'){
    body = `<div style="display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto;padding-right:2px;">
      ${renderDistControls(null, ui.tableDraft.distMode, ui.tableDraft.formula, ui.tableDraft.entries)}
      ${ui.tableDraft.entries.map(e=>renderEntryRow(null, e, ui.tableDraft.distMode)).join('')}
      <button class="btn btn-raised" onclick="addDraftEntry('')">+ Eintrag</button>
    </div>`;
  } else {
    body = `<div style="display:flex;flex-direction:column;gap:10px;max-height:420px;overflow-y:auto;padding-right:2px;">
      <p class="small-muted">Jeder Aspekt wird beim Würfeln unabhängig gezogen — ein Tap liefert alle zusammen.</p>
      ${ui.tableDraft.aspectsDraft.map(a=>`
        <div style="background:var(--panel-raised);border:1px solid var(--border);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div class="row">
            <input type="text" value="${escapeHtml(a.name)}" placeholder="Aspekt, z.B. Wer hat das Sagen?" oninput="onAspectDraftName('${a.id}', this)" style="flex:1;">
            <button class="x-btn" onclick="removeAspectDraft('${a.id}')">✕</button>
          </div>
          ${renderDistControls(a.id, a.distMode, a.formula, a.options)}
          ${a.options.map(e=>renderEntryRow(a.id, e, a.distMode)).join('')}
          <button class="btn btn-raised" onclick="addDraftEntry('${a.id}')">+ Wert</button>
        </div>`).join('')}
      <button class="btn btn-raised" onclick="addAspectDraft()">+ Aspekt hinzufügen</button>
    </div>`;
  }
  return `<div class="modal-overlay"><div class="modal-sheet">
    <div class="row between"><span class="label" style="color:var(--gold);">${isNew?'Neue Tabelle':'Tabelle bearbeiten'}</span>
      <button class="icon-btn" onclick="cancelEditTable()">✕</button></div>
    <input type="text" value="${escapeHtml(ui.tableDraft.name)}" placeholder="Name der Tabelle" oninput="onTableDraftName(this)">
    <input type="text" value="${escapeHtml(ui.tableDraft.group||'')}" placeholder="Gruppe (optional, z.B. „Hyperborea: Terrain")" oninput="onTableDraftGroup(this)" list="table-group-options">
    <datalist id="table-group-options">${[...new Set(getActive().tables.map(t=>t.group).filter(Boolean))].map(g=>`<option value="${escapeHtml(g)}">`).join('')}</datalist>
    ${modeToggle}
    ${body}
    <div class="row">
      ${!isNew ? `<button class="btn btn-outline-wax" onclick="deleteTable('${ui.editingTableId}')">Löschen</button>` : ''}
      <button class="btn btn-gold" style="flex:1;" onclick="saveTable()">✓ Speichern</button>
    </div>
  </div></div>`;
}

function renderComboModal(){
  const active = getActive();
  const isNew = ui.editingComboId==='new';
  return `<div class="modal-overlay"><div class="modal-sheet">
    <div class="row between"><span class="label" style="color:var(--gold);">${isNew?'Neue Kombi':'Kombi bearbeiten'}</span>
      <button class="icon-btn" onclick="cancelEditCombo()">✕</button></div>
    <input type="text" value="${escapeHtml(ui.comboDraft.name)}" placeholder="Name der Kombination" oninput="onComboDraftName(this)">
    <input type="text" value="${escapeHtml(ui.comboDraft.group||'')}" placeholder="Gruppe (optional, z.B. „Triple O“)" oninput="onComboDraftGroup(this)" list="combo-group-options">
    <datalist id="combo-group-options">${active.groupOrder.map(g=>`<option value="${escapeHtml(g)}">`).join('')}</datalist>
    <span class="small-muted">Steht in der Tabellenliste in dieser Gruppe (ohne Gruppe: oben). Tabellen auswählen:</span>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:224px;overflow-y:auto;">
      ${active.tables.map(t=>{
        const checked = ui.comboDraft.tableIds.includes(t.id);
        return `<button class="row between" style="border-radius:10px;padding:10px 12px;background:${checked?'var(--panel-raised)':'transparent'};border:1px solid ${checked?'var(--gold)':'var(--border)'};color:var(--text);" onclick="toggleComboTable('${t.id}')">
          <span>${escapeHtml(t.name)}</span>${checked?'<span style="color:var(--gold);">✓</span>':''}
        </button>`;
      }).join('')}
    </div>
    <div class="row">
      ${!isNew ? `<button class="btn btn-outline-wax" onclick="deleteCombo('${ui.editingComboId}')">Löschen</button>` : ''}
      <button class="btn btn-gold" style="flex:1;" onclick="saveCombo()">✓ Speichern</button>
    </div>
  </div></div>`;
}
