// Karte tab: dungeon / hex-crawl node maps.
// ============================================================
// Karte (dungeon / hex-crawl node maps)
// ============================================================
function getCurrentMap(){
  const active = getActive();
  return active.maps.find(m=>m.id===active.activeMapId) || active.maps[0] || null;
}
function updateCurrentMap(updater){
  const cur = getCurrentMap();
  if(!cur) return;
  updateActive(camp=>({...camp, maps: camp.maps.map(m=>m.id===cur.id ? updater(m) : m)}));
}
function setActiveMapId(id){
  updateActive(camp=>({...camp, activeMapId:id}));
  ui.selectedMapNodeId=null; ui.mapMoveArmedId=null; ui.mapConnectFrom=null; ui.mapPlayConnect=false;
  saveState(); render();
}
function addMap(){
  const id = uid();
  const m = {id, name:'Karte '+(getActive().maps.length+1), description:'', markerNodeId:null, grid:'square', gridSize:40, nodes:[], edges:[]};
  m.time = normMapTime(m);
  updateActive(c=>({...c, maps:[...c.maps, m], activeMapId:id}));
  saveState(); render();
}
function deleteMap(id){
  updateActive(camp=>{
    const maps = camp.maps.filter(m=>m.id!==id);
    return {...camp, maps, activeMapId: camp.activeMapId===id ? (maps[0]?maps[0].id:null) : camp.activeMapId};
  });
  ui.selectedMapNodeId=null; ui.mapMoveArmedId=null; ui.mapConnectFrom=null;
  saveState(); render();
}
function onMapNameInput(el){ updateCurrentMap(m=>({...m, name:el.value})); saveState(); }
function onMapDescInput(el){ updateCurrentMap(m=>({...m, description:el.value})); saveState(); }
function onSelectedMapNodeNameInput(id, el){
  updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>n.id===id?{...n, name:el.value}:n)}));
  saveState();
}
function onSelectedMapNodeDescInput(id, el){
  updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>n.id===id?{...n, desc:el.value}:n)}));
  saveState();
}
function addMapNode(){
  const cur = getCurrentMap();
  if(!cur) return;
  const idx = cur.nodes.length;
  addMapNodeAt(60+(idx%4)*80, 50+Math.floor(idx/4)*80);
}
function areasOn(){ return !!getActive().areasEnabled; }
// Junctions (Kreuzungen): small unnumbered nodes where corridors meet or bend.
// Rooms are numbered without them.
const JUNCTION_R = 8;
function isJunction(n){ return !!n && n.kind==='junction'; }
function nextRoomNum(cur, exceptId){
  // One above the highest room number, so no number is given twice.
  const nums = cur.nodes.filter(n=>!isJunction(n) && n.id!==exceptId).map(n=>parseInt(n.num,10)).filter(x=>!isNaN(x));
  return String((nums.length ? Math.max(...nums) : 0) + 1);
}
function mapNodeLabel(n){ return isJunction(n) ? (n.name && n.name!=='Kreuzung' ? 'Kreuzung · '+n.name : 'Kreuzung') : n.num+' · '+n.name; }
function addMapNodeAt(x, y, brush, extra){
  const cur = getCurrentMap();
  if(!cur) return;
  const snapped = snapToMapGrid(cur, x, y);
  // Terrain/settlement tiles exist on hex maps only.
  const hex = cur.grid==='hex';
  const t = hex && brush && TERRAIN_BY_ID[brush];
  const s = hex && brush && brush.startsWith('set:') && SETTLEMENT_BY_ID[brush.slice(4)];
  const def = t || s;
  const area = areasOn() ? (ui.mapAreaBrush||'').trim() : '';
  const junction = !hex && extra && extra.kind==='junction';
  const num = hex ? String(cur.nodes.length+1) : (junction ? '' : nextRoomNum(cur));
  const node = junction
    ? {id:uid(), kind:'junction', name:'Kreuzung', num:'', x:snapped.x, y:snapped.y, r:JUNCTION_R, desc:'', terrain:null, settlement:null, area, ...(extra||{})}
    : {id:uid(), name: def ? def.label : (area || (hex ? 'Hex ' : 'Raum ')+num), num, x:snapped.x, y:snapped.y, r:16, desc:'',
      terrain: t ? brush : null, settlement: s ? s.id : null, area, ...(extra||{})};
  updateCurrentMap(m=>({...m, nodes:[...m.nodes, node]}));
  saveState(); render();
  return node.id;
}
// ---- Play mode: generate rooms as you explore ----
function addMapEdgeDirect(fromId, toId){
  if(fromId===toId || getCurrentMap().grid==='hex') return;
  updateCurrentMap(m=>m.edges.some(e=>(e.from===fromId&&e.to===toId)||(e.from===toId&&e.to===fromId))
    ? m : {...m, edges:[...m.edges, {id:uid(), from:fromId, to:toId, type:'open', oneway:false}]});
}
// New room at (x,y), connected to `fromId`. It takes over the area of the
// room it's reached from; the 📍 marker follows if the party stood there.
function addConnectedRoomAt(fromId, x, y, kind){
  const cur = getCurrentMap();
  const from = cur.nodes.find(n=>n.id===fromId);
  if(!from) return;
  const extra = kind==='junction' ? {kind:'junction', ...(areasOn() && from.area ? {area:from.area} : {})}
    : (areasOn() && from.area ? {area:from.area, name: from.area} : null);
  const id = addMapNodeAt(x, y, null, extra);
  // Hex maps have no connections — neighbouring hexes are simply adjacent.
  if(cur.grid!=='hex') addMapEdgeDirect(fromId, id);
  if(cur.markerNodeId===fromId) updateCurrentMap(m=>({...m, markerNodeId:id}));
  ui.selectedMapNodeId = id; ui.mapPlayConnect = false;
  saveState(); render();
}
// Free spot next to a room: grid neighbours (hex / square) or a ring of
// positions around it (no grid); preferring right, down, left, up.
function freeNeighbourSpot(cur, n){
  const s = cur.gridSize||40;
  let cands;
  if(cur.grid==='hex'){
    const ax = hexPixelToAxial(n.x, n.y, s), a = hexRound(ax.q, ax.r);
    cands = [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]].map(([dq,dr])=>hexAxialToPixel(a.q+dq, a.r+dr, s));
  } else {
    const d = cur.grid==='square' ? s : 80;
    cands = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]].map(([dx,dy])=>({x:n.x+dx*d, y:n.y+dy*d}));
  }
  const minDist = cur.grid==='none' ? 40 : s*0.8;
  return cands.find(p=>p.x>0 && p.y>0 && !cur.nodes.some(o=>Math.hypot(o.x-p.x, o.y-p.y)<minDist)) || null;
}
function addConnectedRoomAuto(fromId, kind){
  const cur = getCurrentMap();
  const from = cur && cur.nodes.find(n=>n.id===fromId);
  if(!from) return;
  const spot = freeNeighbourSpot(cur, from);
  if(!spot){ alert('Kein freier Platz direkt daneben — tippe auf eine leere Stelle in der Karte.'); return; }
  addConnectedRoomAt(fromId, spot.x, spot.y, kind);
}
function togglePlayConnect(){ ui.mapPlayConnect = !ui.mapPlayConnect; render(); }
function setMapGridType(type){
  const cur = getCurrentMap();
  if(type==='hex' && cur && cur.grid!=='hex' && cur.edges.length
    && !confirm(`Hex-Karten haben keine Verbindungen — die ${cur.edges.length} Verbindung(en) dieser Karte werden gelöscht. Fortfahren?`)) return;
  ui.mapConnectFrom = null; ui.mapPlayConnect = false;
  // Switching to squares: put every room into a cell. Hex: no connections.
  updateCurrentMap(m=>{
    // A map whose time was never used gets the defaults of its kind
    // (hex: clock with step buttons, otherwise turns with torch & lantern).
    const t = normMapTime(m);
    const fresh = !t.on && !t.turn;
    return {...m, grid:type, edges: type==='hex' ? [] : m.edges, nodes: type==='square'
      ? m.nodes.map(n=>({...n, ...squareGridSnap(n.x, n.y, m.gridSize)}))
      : m.nodes,
      time: fresh ? normMapTime({grid:type}) : t};
  });
  saveState(); render();
}
// While dragging only the map is redrawn: a full render() would replace the
// slider under the finger and end the drag on touch screens.
function onMapGridSizeInput(el, done){
  const newSize = parseInt(el.value,10)||40;
  updateCurrentMap(m=>{
    const oldSize = m.gridSize||40;
    if(oldSize===newSize) return m;
    const scale = newSize/oldSize;
    let nodes;
    if(m.grid==='hex'){
      // Reproject each room's axial hex coordinate at the new cell size, so
      // rooms keep their relative position on the (resized) hex grid instead
      // of drifting off it.
      nodes = m.nodes.map(n=>{
        const {q,r} = hexPixelToAxial(n.x, n.y, oldSize);
        const rounded = hexRound(q, r);
        const px = hexAxialToPixel(rounded.q, rounded.r, newSize);
        return {...n, x:Math.round(px.x), y:Math.round(px.y)};
      });
    } else {
      // Scale every room's position from the grid origin by the same factor
      // the grid itself just scaled by, then re-snap onto the resized grid.
      nodes = m.nodes.map(n=>{
        const scaledMap = {grid:m.grid, gridSize:newSize};
        const snapped = snapToMapGrid(scaledMap, n.x*scale, n.y*scale);
        return {...n, x:snapped.x, y:snapped.y};
      });
    }
    return {...m, gridSize:newSize, nodes};
  });
  if(done){ saveState(); render(); } else mountMapSvg();
}
function toggleMapConnectMode(){
  ui.mapMoveArmedId = null; ui.mapBrush = null;
  ui.mapConnectFrom = (ui.mapConnectFrom==null) ? 'PENDING' : null;
  render();
}
// Brush (manage mode): tapping empty space creates a hex with it, tapping an
// existing hex applies it. Values: a terrain id; 'set:city' / 'set:town'
// (settlement on top of the terrain — applying the same one again removes
// it); '__clear' (removes terrain and settlement).
function setMapBrush(id){
  ui.mapBrush = (ui.mapBrush===id) ? null : id;
  if(ui.mapBrush!=='river' && ui.mapBrush!=='road') endMapLine();
  ui.mapConnectFrom = null; ui.mapMoveArmedId = null;
  render();
}
function applyBrushToNode(n, brush){
  if(!brush) return n;
  if(brush==='__clear') return {...n, terrain:null, settlement:null, lake:false};
  if(brush==='ov:lake') return {...n, lake:!n.lake};
  if(brush.startsWith('set:')){
    const s = brush.slice(4);
    return {...n, settlement: n.settlement===s ? null : s};
  }
  return {...n, terrain: brush};
}
function paintMapNode(id, brush){
  updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>n.id===id ? applyBrushToNode(n, brush) : n)}));
  saveState(); render();
}
// Applies the terrain/settlement brush and the area brush (both optional).
function applyBrushesToNode(id){
  const area = areasOn() ? (ui.mapAreaBrush||'').trim() : '';
  updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>{
    if(n.id!==id) return n;
    const painted = m.grid==='hex' ? applyBrushToNode(n, ui.mapBrush) : n;
    return area ? {...painted, area} : painted;
  })}));
  saveState(); render();
}
function onMapAreaBrushInput(el){ ui.mapAreaBrush = el.value; }
// Table names offered for areas: tables that aren't terrain sub-tables
// ("Forest: ANIMAL 1") — i.e. the area/region tables.
function areaTableNames(){
  return getActive().tables.map(t=>t.name).filter(n=>!/: [A-Z]/.test(n));
}
function areaDatalistHtml(){
  return `<datalist id="area-table-names">${areaTableNames().map(n=>`<option value="${escapeHtml(n)}"></option>`).join('')}</datalist>`;
}
function brushLabel(brush){
  if(brush==='__clear') return 'Gelände, Siedlung & Lake entfernen';
  if(brush==='__delete') return 'Löschen';
  if(brush==='river') return 'River';
  if(brush==='road') return 'Road';
  if(brush==='ov:lake') return 'Lake (auf Gelände setzen)';
  if(brush.startsWith('set:')) return SETTLEMENT_BY_ID[brush.slice(4)].label;
  return TERRAIN_BY_ID[brush].label;
}
function armMoveMapNode(id){ ui.mapConnectFrom=null; ui.mapPlayConnect=false; ui.mapBrush=null; ui.mapMoveArmedId=id; render(); }
function cancelMoveMapNode(){ ui.mapMoveArmedId=null; render(); }
function selectMapNode(id){
  if(ui.mapMoveArmedId) return;   // moving: only an empty spot counts
  if(ui.managing){
    if(ui.mapConnectFrom==='PENDING'){ ui.mapConnectFrom=id; render(); return; }
    if(ui.mapConnectFrom && ui.mapConnectFrom!=='PENDING'){
      if(ui.mapConnectFrom!==id) startNewMapEdge(ui.mapConnectFrom, id);
      ui.mapConnectFrom=null; render(); return;
    }
    if(ui.mapBrush==='__delete'){ deleteMapNode(id); return; }
    if(ui.mapBrush==='river' || ui.mapBrush==='road'){ extendMapLine(ui.mapBrush, id); return; }
    if(ui.mapBrush || (areasOn() && (ui.mapAreaBrush||'').trim())){ applyBrushesToNode(id); return; }
    startEditMapNode(id);
    return;
  }
  if(ui.mapPlayConnect && ui.selectedMapNodeId && ui.selectedMapNodeId!==id){
    addMapEdgeDirect(ui.selectedMapNodeId, id);
    ui.mapPlayConnect = false;
    saveState(); render();
    return;
  }
  ui.mapPlayConnect = false;
  ui.mapSheet = null;
  ui.selectedMapNodeId = (ui.selectedMapNodeId===id) ? null : id;
  render();
  if(ui.selectedMapNodeId) requestAnimationFrame(()=>revealMapNode(id));
}
function onMapCanvasClick(evt){
  const svg = evt.currentTarget;
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  const x = Math.round((evt.clientX-rect.left)/rect.width*vb.width + vb.x);
  const y = Math.round((evt.clientY-rect.top)/rect.height*vb.height + vb.y);
  // "Verschieben" in the room form works while playing too: the next tap on
  // the map is the new spot, not a new room.
  if(ui.mapMoveArmedId){
    const id = ui.mapMoveArmedId;
    const cur = getCurrentMap();
    const snapped = snapToMapGrid(cur, x, y);
    updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>n.id===id?{...n,x:snapped.x,y:snapped.y}:n)}));
    ui.mapMoveArmedId=null;
    saveState(); render();
    return;
  }
  if(!ui.managing){
    // Play mode: empty spot + selected room = new room connected to it.
    const cur = getCurrentMap();
    if(ui.mapPlayConnect){ ui.mapPlayConnect=false; render(); return; }
    if(ui.selectedMapNodeId) addConnectedRoomAt(ui.selectedMapNodeId, x, y);
    else if(cur && cur.nodes.length===0){ ui.selectedMapNodeId = addMapNodeAt(x, y); render(); }
    return;
  }
  if(ui.mapConnectFrom){
    // tapping empty space cancels an in-progress connection instead of adding a room
    ui.mapConnectFrom=null; render();
    return;
  }
  if(ui.mapBrush==='__delete' || ui.mapBrush==='river' || ui.mapBrush==='road') return; // these brushes only act on fields
  addMapNodeAt(x, y, ui.mapBrush && ui.mapBrush!=='__clear' ? ui.mapBrush : null, ui.mapNewKind==='junction' ? {kind:'junction'} : null);
}
function setMapNewKind(kind){ ui.mapNewKind = kind; render(); }
function setMarkerHere(nodeId){
  updateCurrentMap(m=>({...m, markerNodeId:nodeId}));
  saveState(); render();
}
function startEditMapNode(id){
  const cur = getCurrentMap();
  const n = cur && cur.nodes.find(x=>x.id===id);
  if(!n) return;
  ui.editingMapNodeId = id;
  ui.mapNodeDraft = {name:n.name, num:n.num, desc:n.desc, r:n.r, terrain:n.terrain||null, settlement:n.settlement||null, area:n.area||'', lake:!!n.lake, kind: isJunction(n) ? 'junction' : 'room'};
  render();
}
function cancelMapNodeModal(){ ui.editingMapNodeId=null; ui.mapNodeDraft=null; render(); }
function saveMapNode(){
  const id = ui.editingMapNodeId, d = ui.mapNodeDraft;
  const cur = getCurrentMap(), old = cur.nodes.find(n=>n.id===id);
  const toJ = d.kind==='junction' && cur.grid!=='hex', wasJ = isJunction(old);
  updateCurrentMap(m=>({...m, nodes: m.nodes.map(n=>{
    if(n.id!==id) return n;
    const out = {
    ...n,
    // A room's default name ("Raum 3") doesn't carry over to a junction.
    name: (toJ && !wasJ && /^Raum \d+$/.test(d.name.trim())) ? 'Kreuzung' : (d.name.trim() || (toJ ? 'Kreuzung' : n.name)),
    num: toJ ? '' : (!wasJ && d.num!=null && String(d.num).trim()!=='') ? String(d.num).trim() : (wasJ ? nextRoomNum(cur, id) : n.num),
    desc: d.desc,
    r: toJ ? JUNCTION_R : (wasJ ? 16 : Math.max(10, Math.min(40, parseInt(d.r,10)||n.r))),
    terrain: d.terrain || null,
    settlement: d.settlement || null,
    area: (d.area||'').trim(),
    lake: !!d.lake,
    };
    if(toJ) out.kind = 'junction'; else delete out.kind;
    // A former junction becomes "Raum n" unless it was given a name.
    if(wasJ && !toJ && out.name==='Kreuzung') out.name = 'Raum '+out.num;
    return out;
  })}));
  ui.editingMapNodeId=null; ui.mapNodeDraft=null;
  saveState(); render();
}
function deleteMapNode(id){
  const cur0 = getCurrentMap(), n0 = cur0 && cur0.nodes.find(n=>n.id===id);
  const links = n0 && isJunction(n0) ? cur0.edges.filter(e=>e.from===id || e.to===id) : [];
  if(links.length===2){
    const [a, b] = links.map(e=>e.from===id ? e.to : e.from);
    if(a!==b && confirm('Die beiden Gänge dieser Kreuzung durchverbinden?')) addMapEdgeDirect(a, b);
  }
  updateCurrentMap(m=>({...m,
    nodes: m.nodes.filter(n=>n.id!==id),
    edges: m.edges.filter(e=>e.from!==id && e.to!==id),
    rivers: linesWithoutNode(m.rivers, id),
    roads: linesWithoutNode(m.roads, id),
    markerNodeId: m.markerNodeId===id ? null : m.markerNodeId,
  }));
  if(ui.selectedMapNodeId===id) ui.selectedMapNodeId=null;
  ui.editingMapNodeId=null; ui.mapNodeDraft=null;
  saveState(); render();
}
function startNewMapEdge(fromId, toId){
  ui.editingMapEdgeId = 'new';
  ui.mapEdgeDraft = {from:fromId, to:toId, type:'open', oneway:false, label:'', desc:''};
  render();
}
function startEditMapEdge(id){
  const cur = getCurrentMap();
  const e = cur && cur.edges.find(x=>x.id===id);
  if(!e) return;
  ui.editingMapEdgeId = id;
  ui.mapEdgeDraft = {from:e.from, to:e.to, type:e.type, oneway:e.oneway, label:e.label||'', desc:e.desc||''};
  render();
}
function cancelMapEdgeModal(){ ui.editingMapEdgeId=null; ui.mapEdgeDraft=null; render(); }
function setMapEdgeDraftType(type){ ui.mapEdgeDraft.type=type; render(); }
function toggleMapEdgeDraftOneway(){ ui.mapEdgeDraft.oneway=!ui.mapEdgeDraft.oneway; render(); }
function saveMapEdge(){
  const d = ui.mapEdgeDraft;
  if(ui.editingMapEdgeId==='new'){
    const id = uid();
    updateCurrentMap(m=>({...m, edges:[...m.edges, {id, from:d.from, to:d.to, type:d.type, oneway:d.oneway, label:(d.label||'').trim(), desc:d.desc||''}]}));
  } else {
    const id = ui.editingMapEdgeId;
    updateCurrentMap(m=>({...m, edges: m.edges.map(e=>e.id===id?{...e, type:d.type, oneway:d.oneway, label:(d.label||'').trim(), desc:d.desc||''}:e)}));
  }
  ui.editingMapEdgeId=null; ui.mapEdgeDraft=null;
  saveState(); render();
}
function deleteMapEdge(id){
  updateCurrentMap(m=>({...m, edges: m.edges.filter(e=>e.id!==id)}));
  ui.editingMapEdgeId=null; ui.mapEdgeDraft=null;
  saveState(); render();
}
// ---- Map drawing: one persistent <svg>, updated in place ----
// render() rebuilds the page as HTML, but the map SVG is kept between renders
// and patched: the hex layer only replaces hexes whose drawing changed, and
// selection, move
// target, 📍 marker, connections and grid are small separate layers. So a
// tap on a map with thousands of hexes costs about the same as on a small one.
const SVG_NS = 'http://www.w3.org/2000/svg';
let mapDom = null; // {svg, mapId, grid, gridSize, images, defsKey, gridKey, nodeEls: Map(id -> {markup, el}), order: [ids]}
function svgFromMarkup(markup){
  const tmp = document.createElementNS(SVG_NS, 'svg');
  tmp.innerHTML = markup;
  return tmp.firstElementChild;
}
function mapNodeRadius(cur, n){ return cur.grid==='hex' ? cur.gridSize : n.r; }
// One hex/room, independent of UI state (selection etc. live in the overlay).
function mapNodeMarkup(cur, n){
  const hexMode = cur.grid==='hex';
  const r = mapNodeRadius(cur, n);
  const tileFill = terrainFill(n.terrain) || terrainFill(n.settlement);
  // Tiles only on hex maps; elsewhere terrain data is kept but not shown.
  const tile = hexMode ? hexTileUseSvg(n.terrain, n.settlement, n.x, n.y, r, TERRAIN_INK, 1) : '';
  if(!hexMode && isJunction(n)){
    // X in a small circle; a larger invisible circle makes it easy to tap.
    const k = 3.6;
    return `<g onclick="event.stopPropagation(); selectMapNode('${n.id}')" style="cursor:pointer;">
      <circle cx="${n.x}" cy="${n.y}" r="14" fill="transparent"></circle>
      <circle cx="${n.x}" cy="${n.y}" r="${JUNCTION_R}" fill="var(--bg)" stroke="var(--gold-dim)" stroke-width="1.5"></circle>
      <path d="M${n.x-k},${n.y-k} L${n.x+k},${n.y+k} M${n.x+k},${n.y-k} L${n.x-k},${n.y+k}" stroke="var(--gold)" stroke-width="2.2" stroke-linecap="round" style="pointer-events:none;"></path></g>`;
  }
  const shape = tile || (hexMode
    ? `<polygon points="${hexCornersPoints(n.x,n.y,r)}" fill="var(--panel-raised)" stroke="var(--border)" stroke-width="2"></polygon>`
    : `<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="var(--panel-raised)" stroke="var(--border)" stroke-width="2"></circle>`);
  // On a tile the number sits at the lower edge with a halo, so the symbol stays visible.
  const numText = tile
    ? `<text x="${n.x}" y="${n.y + r*0.8}" text-anchor="middle" font-size="${hexMode ? Math.max(8, r*0.28).toFixed(1) : 9}" font-weight="700" fill="${TERRAIN_INK}" stroke="${tileFill}" stroke-width="3" paint-order="stroke" style="pointer-events:none;">${escapeHtml(n.num)}</text>`
    : `<text x="${n.x}" y="${n.y+4}" text-anchor="middle" font-size="12" fill="var(--text)" style="pointer-events:none;">${escapeHtml(n.num)}</text>`;
  return `<g onclick="event.stopPropagation(); selectMapNode('${n.id}')" style="cursor:pointer;">${shape}${numText}</g>`;
}
// ---- Rivers, roads and lakes (hex maps), drawn like the Hyperborea atlas ----
const MAP_WATER = '#5fc2b8', MAP_WATER_INK = '#1d4650', MAP_ROAD = '#9b4a2c';
// Rivers and roads are both lines through hex centres: map.rivers / map.roads.
const MAP_LINE_KEY = {river:'rivers', road:'roads'};
function mapNodeOnLine(map, kind, id){ return (map[MAP_LINE_KEY[kind]]||[]).some(r=>r.nodes.length>1 && r.nodes.includes(id)); }
function mapNodeOnRiver(map, id){ return mapNodeOnLine(map, 'river', id); }
// Removes a hex from every line; a line split by it becomes two.
function linesWithoutNode(lines, id){
  const out = [];
  (lines||[]).forEach(r=>{
    let part = [];
    r.nodes.forEach(n=>{
      if(n===id){ if(part.length>1) out.push({id: out.some(o=>o.id===r.id) ? uid() : r.id, nodes:part}); part = []; }
      else part.push(n);
    });
    if(part.length>1) out.push({id: out.some(o=>o.id===r.id) ? uid() : r.id, nodes:part});
  });
  return out;
}
// River/road brush: first tap starts a line, each further tap extends it to
// that hex, tapping its last hex again finishes it.
function extendMapLine(kind, id){
  const key = MAP_LINE_KEY[kind], cur = getCurrentMap();
  const line = ui.mapLineId && (cur[key]||[]).find(r=>r.id===ui.mapLineId);
  if(line && line.nodes[line.nodes.length-1]===id){ endMapLine(); render(); return; }
  if(line) updateCurrentMap(m=>({...m, [key]: m[key].map(r=>r.id===line.id ? {...r, nodes:[...r.nodes, id]} : r)}));
  else {
    const rid = uid();
    updateCurrentMap(m=>({...m, [key]:[...(m[key]||[]), {id:rid, nodes:[id]}]}));
    ui.mapLineId = rid;
  }
  saveState(); render();
}
// Finishes the line being drawn; a line of a single hex is dropped.
function endMapLine(){
  if(!ui.mapLineId) return;
  const rid = ui.mapLineId;
  ui.mapLineId = null;
  if(getCurrentMap()) updateCurrentMap(m=>({...m, rivers:(m.rivers||[]).filter(r=>r.id!==rid || r.nodes.length>1), roads:(m.roads||[]).filter(r=>r.id!==rid || r.nodes.length>1)}));
  saveState();
}
function removeLinesAtNode(kind, id){
  const key = MAP_LINE_KEY[kind];
  updateCurrentMap(m=>({...m, [key]: linesWithoutNode(m[key], id)}));
  saveState(); render();
}
function riverPathD(pts, seed){
  // Gentle meander: each step curves to alternating sides around its midpoint.
  let d = `M${pts[0].x},${pts[0].y}`;
  for(let i=1;i<pts.length;i++){
    const a = pts[i-1], b = pts[i];
    const mx = (a.x+b.x)/2, my = (a.y+b.y)/2, L = Math.hypot(b.x-a.x, b.y-a.y)||1;
    const side = ((i+seed)%2 ? 1 : -1) * L*0.12;
    const cx = (a.x+mx)/2 - (b.y-a.y)/L*side, cy = (a.y+my)/2 + (b.x-a.x)/L*side;
    d += ` Q${cx.toFixed(1)},${cy.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)} T${b.x},${b.y}`;
  }
  return d;
}
function lakeBlobSvg(x, y, s){
  // Irregular pond in the 40-unit space, scaled by s.
  const P = (dx, dy) => `${(x+dx*s).toFixed(1)},${(y+dy*s).toFixed(1)}`;
  const d = `M${P(-14,-2)} C${P(-16,-14)} ${P(-2,-17)} ${P(6,-11)} C${P(15,-12)} ${P(18,-1)} ${P(12,6)} C${P(9,15)} ${P(-4,14)} ${P(-7,8)} C${P(-12,9)} ${P(-15,5)} ${P(-14,-2)} Z`;
  return `<path d="${d}" fill="${MAP_WATER}" stroke="${MAP_WATER_INK}" stroke-width="${(1.8*s).toFixed(2)}" stroke-linejoin="round"></path>`
    + `<path d="M${P(-6,-1)} q${(3*s).toFixed(1)},${(-2*s).toFixed(1)} ${(6*s).toFixed(1)},0 t${(6*s).toFixed(1)},0" fill="none" stroke="${MAP_WATER_INK}" stroke-width="${(0.9*s).toFixed(2)}" opacity="0.6"></path>`;
}
function mapWaterMarkup(cur){
  if(cur.grid!=='hex') return '';
  const byId = new Map(cur.nodes.map(n=>[n.id, n]));
  const k = cur.gridSize/40;
  let out = '';
  (cur.rivers||[]).forEach((r, ri)=>{
    const pts = r.nodes.map(id=>byId.get(id)).filter(Boolean);
    if(pts.length<2) return;
    const d = riverPathD(pts, ri);
    out += `<path d="${d}" fill="none" stroke="${MAP_WATER_INK}" stroke-width="${(5.2*k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"></path>`
      + `<path d="${d}" fill="none" stroke="${MAP_WATER}" stroke-width="${(3*k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"></path>`;
  });
  // Roads: thin red-brown ink lines straight from centre to centre, over the rivers (bridges).
  (cur.roads||[]).forEach(r=>{
    const pts = r.nodes.map(id=>byId.get(id)).filter(Boolean);
    if(pts.length<2) return;
    const d = 'M'+pts.map(p=>`${p.x},${p.y}`).join(' L');
    out += `<path d="${d}" fill="none" stroke="#f3e3c8" stroke-width="${(4.6*k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"></path>`
      + `<path d="${d}" fill="none" stroke="${MAP_ROAD}" stroke-width="${(2.6*k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"></path>`;
  });
  // Lakes above the rivers that run into them; beside a city/town symbol.
  cur.nodes.forEach(n=>{
    if(!n.lake) return;
    const shared = SETTLEMENT_BY_ID[n.settlement] && TERRAIN_BY_ID[n.terrain];
    out += shared ? lakeBlobSvg(n.x - 13*k, n.y + 10*k, 0.6*k) : lakeBlobSvg(n.x, n.y - 2*k, 1.05*k);
  });
  // The river/road being drawn: mark its current end.
  const open = ui.mapLineId && [...(cur.rivers||[]), ...(cur.roads||[])].find(r=>r.id===ui.mapLineId);
  const end = open && byId.get(open.nodes[open.nodes.length-1]);
  const isRoad = open && (cur.roads||[]).includes(open);
  if(end) out += `<circle cx="${end.x}" cy="${end.y}" r="${(6*k).toFixed(1)}" fill="${isRoad ? MAP_ROAD : MAP_WATER}" stroke="${isRoad ? '#f3e3c8' : MAP_WATER_INK}" stroke-width="${(2*k).toFixed(1)}"></circle>`;
  return out;
}
function waterIconSvg(id, size){
  const icon = id==='road'
    ? `<path d="M6,24 L17,17 L28,11" fill="none" stroke="${MAP_ROAD}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>`
    : id==='river'
    ? `<path d="M6,26 Q12,18 17,21 T28,10" fill="none" stroke="${MAP_WATER_INK}" stroke-width="5" stroke-linecap="round"></path><path d="M6,26 Q12,18 17,21 T28,10" fill="none" stroke="${MAP_WATER}" stroke-width="3" stroke-linecap="round"></path>`
    : lakeBlobSvg(17, 18, 0.62);
  return `<svg viewBox="0 0 34 34" width="${size||34}" height="${size||34}" aria-hidden="true"><polygon points="${hexCornersPoints(17,17,16)}" fill="#e9c79c" stroke="${TERRAIN_INK}" stroke-width="1"></polygon>${icon}</svg>`;
}
const OVERLAY_TERRAINS = new Set(['river','lake']);
const MAP_MARKER_RED = '#d8322a';
// Selection / move target outlines and the 📍 party marker.
function mapOverlayMarkup(cur){
  const hexMode = cur.grid==='hex';
  const outline = (n, color) => {
    const r = mapNodeRadius(cur, n) + (isJunction(n) && !hexMode ? 3 : 0);
    return hexMode
      ? `<polygon points="${hexCornersPoints(n.x,n.y,r)}" fill="none" stroke="${color}" stroke-width="4"></polygon>`
      : `<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="none" stroke="${color}" stroke-width="4"></circle>`;
  };
  let out = '';
  const byId = id => id ? cur.nodes.find(n=>n.id===id) : null;
  const sel = byId(ui.selectedMapNodeId), armed = byId(ui.mapMoveArmedId), marker = byId(cur.markerNodeId);
  if(sel) out += outline(sel, 'var(--gold)');
  if(armed) out += outline(armed, 'var(--wax)');
  if(marker){
    // Red pin above the room plus a red ring around it, so the party stands out
    // even on a busy map. Scales with the hex size.
    const n = marker, r = mapNodeRadius(cur, n);
    const topR = hexMode ? hexApothem(cur.gridSize) : r;
    const k = hexMode ? cur.gridSize/24 : 1.2;
    const bulbR = 6.5*k, tailLen = 9*k, gap = 2*k;
    const tipY = n.y - topR*0.12 - gap, bulbCy = tipY - tailLen;
    out += outline(n, MAP_MARKER_RED);
    out += `<polygon points="${(n.x-3.4*k).toFixed(1)},${(bulbCy+bulbR*0.75).toFixed(1)} ${(n.x+3.4*k).toFixed(1)},${(bulbCy+bulbR*0.75).toFixed(1)} ${n.x},${tipY.toFixed(1)}" fill="${MAP_MARKER_RED}" stroke="#fff" stroke-width="${(1.2*k).toFixed(1)}" stroke-linejoin="round"></polygon>
      <circle cx="${n.x}" cy="${bulbCy.toFixed(1)}" r="${bulbR.toFixed(1)}" fill="${MAP_MARKER_RED}" stroke="#fff" stroke-width="${(1.4*k).toFixed(1)}"></circle>
      <circle cx="${n.x}" cy="${bulbCy.toFixed(1)}" r="${(2.6*k).toFixed(1)}" fill="#fff"></circle>`;
  }
  return out;
}
// Visible connections and (manage mode) their tap targets.
function mapEdgesMarkup(cur){
  const hexMode = cur.grid==='hex';
  // Connections aren't used on hex maps.
  if(hexMode) return {lines:'', hits:''};
  const geoms = curvedEdgeGeometry(cur.nodes, cur.edges, 18);
  // Touching hex cells leave zero line length between them — then a small
  // doorway marker on the shared wall stands in for the line.
  const edgeGeoms = geoms.map(g=>{
    const A=g.A, B=g.B;
    const rA = hexMode ? hexApothem(cur.gridSize) : A.r;
    const rB = hexMode ? hexApothem(cur.gridSize) : B.r;
    const start = circleEdgePoint(A.x, A.y, rA, g.mx, g.my);
    const end = circleEdgePoint(B.x, B.y, rB, g.mx, g.my);
    return {g, e:g.edge, start, end, segLen:Math.hypot(end.x-start.x, end.y-start.y)};
  });
  // Short text in a box on the curve's midpoint; "…" when there is only a description.
  const labels = edgeGeoms.map(({g,e,start,end})=>{
    const text = e.label || (e.desc ? '…' : '');
    if(!text) return null;
    const cx = 0.25*start.x + 0.5*g.mx + 0.25*end.x, cy = 0.25*start.y + 0.5*g.my + 0.25*end.y;
    return {cx, cy, w:labelBoxWidth(text), h:16, edgeId:e.id, text};
  }).filter(Boolean);
  resolveLabelOverlaps(labels, 6);
  const labelSvg = labels.map(l=>`<rect x="${l.cx-l.w/2}" y="${l.cy-l.h/2}" width="${l.w}" height="${l.h}" rx="4" fill="var(--bg)" stroke="var(--border)"></rect>
    <text x="${l.cx}" y="${l.cy+3.5}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${escapeHtml(l.text)}</text>`).join('');
  const labelHits = labels.map(l=>`<rect x="${l.cx-l.w/2}" y="${l.cy-l.h/2}" width="${l.w}" height="${l.h}" fill="transparent" style="cursor:pointer;" onclick="if(ui.mapMoveArmedId) return; event.stopPropagation(); startEditMapEdge('${l.edgeId}')"></rect>`).join('');
  const hits = edgeGeoms.map(({e,start,end,segLen,g})=>{
    if(segLen<12){
      const midx=(start.x+end.x)/2, midy=(start.y+end.y)/2;
      return `<circle cx="${midx}" cy="${midy}" r="10" fill="transparent" style="cursor:pointer;" onclick="if(ui.mapMoveArmedId) return; event.stopPropagation(); startEditMapEdge('${e.id}')"></circle>`;
    }
    return `<path d="M ${start.x} ${start.y} Q ${g.mx} ${g.my} ${end.x} ${end.y}" fill="none" stroke="transparent" stroke-width="16" style="cursor:pointer;" onclick="if(ui.mapMoveArmedId) return; event.stopPropagation(); startEditMapEdge('${e.id}')"></path>`;
  }).join('') + labelHits;
  const lines = edgeGeoms.map(({g,e,start,end,segLen})=>{
    const dashed = e.type==='secret' ? 'stroke-dasharray="5,5"' : '';
    if(segLen<12){
      const midx=(start.x+end.x)/2, midy=(start.y+end.y)/2;
      const angle = Math.atan2(g.B.y-g.A.y, g.B.x-g.A.x)*180/Math.PI;
      const secretRing = e.type==='secret' ? `<circle cx="${midx}" cy="${midy}" r="7" fill="none" stroke="var(--gold-dim)" stroke-width="1.5" stroke-dasharray="3,2"></circle>` : '';
      const mark = e.oneway
        ? `<g transform="translate(${midx},${midy}) rotate(${angle})"><path d="M -4,-5 L 5,0 L -4,5 z" fill="var(--gold-dim)"></path></g>`
        : `<circle cx="${midx}" cy="${midy}" r="4" fill="var(--gold-dim)"></circle>`;
      return secretRing + mark;
    }
    const marker = e.oneway ? 'marker-end="url(#map-arrow)"' : '';
    return `<path d="M ${start.x} ${start.y} Q ${g.mx} ${g.my} ${end.x} ${end.y}" fill="none" stroke="var(--gold-dim)" stroke-width="2" ${dashed} ${marker}></path>`;
  }).join('') + labelSvg;
  return {lines, hits};
}
// Which tile/mark definitions the map needs; `key` changes only when that set
// does (the markup itself can be ~1 MB with imported images, so it's only
// built when needed).
function mapTileDefsNeeded(cur){
  const baseIds = new Set(), markIds = new Set();
  if(cur.grid==='hex') cur.nodes.forEach(n=>{
    const b = tileBaseId(n.terrain, n.settlement);
    if(b) baseIds.add(b);
    if(TERRAIN_BY_ID[n.terrain] && SETTLEMENT_BY_ID[n.settlement]) markIds.add(n.settlement);
  });
  return {baseIds, markIds, key:[...baseIds].sort().join(',')+'|'+[...markIds].sort().join(',')};
}
// Called by render() after the page HTML is in place: puts the (kept or new)
// map SVG into #map-wrap and brings it up to date.
function mountMapSvg(){
  const wrap = document.getElementById('map-wrap');
  if(!wrap) return;
  const cur = getCurrentMap();
  if(!cur) return;
  const hexMode = cur.grid==='hex';
  // Structural changes (other map, grid type/size, tile images) → start over.
  const fresh = !mapDom || mapDom.mapId!==cur.id || mapDom.grid!==cur.grid || mapDom.gridSize!==cur.gridSize || mapDom.images!==TERRAIN_IMAGES;
  if(fresh){
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('onclick', 'onMapCanvasClick(event)');
    svg.innerHTML = `<defs><marker id="map-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--gold-dim)"></path></marker><g id="map-tile-defs"></g></defs>
      <g id="map-grid"></g><g id="map-nodes"></g><g id="map-water" style="pointer-events:none;"></g><g id="map-edges" style="pointer-events:none;"></g><g id="map-edge-hits"></g><g id="map-overlay" style="pointer-events:none;"></g>`;
    mapDom = {svg, mapId:cur.id, grid:cur.grid, gridSize:cur.gridSize, images:TERRAIN_IMAGES, defsKey:null, gridKey:null, layers:{}, nodeEls:new Map(), order:[]};
  }
  const svg = mapDom.svg;
  const layer = id => svg.querySelector('#'+id);

  // Size (fits all rooms) and zoom.
  // On a grid, leave three free cells around the rooms (on every side, so the
  // map can grow up and left too: coordinates may go negative).
  const pad = cur.grid==='none' ? 30 : cur.gridSize*3;
  const topMargin = 30;
  let X0 = 0, Y0 = 0, X1 = 320, Y1 = 220;
  cur.nodes.forEach(n=>{
    const r = mapNodeRadius(cur, n);
    X0 = Math.min(X0, n.x-r-pad); Y0 = Math.min(Y0, n.y-r-pad);
    X1 = Math.max(X1, n.x+r+pad); Y1 = Math.max(Y1, n.y+r+pad);
  });
  if(cur.grid==='none'){ X0 = 0; Y0 = 0; } // rooms-only maps keep their origin
  let W = X1-X0, H = Y1-Y0;
  // The panel has a fixed height (CSS); the drawing fills it. At 100% the map
  // fits the panel's width, and the space above/below shows more grid. Zoomed
  // out, even more of the map around it shows (room to tap new fields).
  if(wrap.style.aspectRatio) wrap.style.aspectRatio = '';
  mapDom.baseW = W; mapDom.baseH = H+topMargin;
  const z = zoomView('map').z;
  if(z<=1 && wrap.clientWidth){
    const px = z*wrap.clientWidth/W; // screen px per map unit at this zoom
    const W2 = Math.round(W/z), H2 = Math.max(H, Math.round(wrap.clientHeight/px) - topMargin);
    if(cur.grid!=='none'){ X0 -= Math.round((W2-W)/2); Y0 -= Math.round((H2-H)/2); } // rooms-only maps keep their origin
    W = W2; H = H2;
  }
  const setAttr = (k, v) => { v = String(v); if(svg.getAttribute(k)!==v) svg.setAttribute(k, v); };
  setAttr('viewBox', `${X0} ${Y0-topMargin} ${W} ${H+topMargin}`);
  setAttr('width', W); setAttr('height', H+topMargin);
  setAttr('style', zoomSvgStyle('map'));

  const gridKey = `${cur.grid}|${cur.gridSize}|${X0}|${Y0}|${W}|${H}`;
  if(mapDom.gridKey!==gridKey){ layer('map-grid').innerHTML = gridPatternSvg(cur.grid, W, H, cur.gridSize, 'map', X0, Y0-topMargin, H+topMargin); mapDom.gridKey = gridKey; }

  const need = mapTileDefsNeeded(cur);
  if(mapDom.defsKey!==need.key){ layer('map-tile-defs').innerHTML = tileDefsSvg(need.baseIds, need.markIds); mapDom.defsKey = need.key; }

  // Hex layer: reuse the element of every hex whose markup is unchanged.
  // (Compared by markup, not object identity: saving re-normalizes the
  // campaign, which recreates every node object.)
  const nodesLayer = layer('map-nodes');
  const nextEls = new Map(), order = [];
  cur.nodes.forEach(n=>{
    const markup = mapNodeMarkup(cur, n);
    const prev = mapDom.nodeEls.get(n.id);
    let el;
    if(prev && prev.markup===markup) el = prev.el;
    else {
      el = svgFromMarkup(markup);
      if(prev) prev.el.replaceWith(el);
    }
    nextEls.set(n.id, {markup, el});
    order.push(n.id);
  });
  mapDom.nodeEls.forEach((v, id)=>{ if(!nextEls.has(id)) v.el.remove(); });
  // Keep DOM order = data order without moving existing elements where
  // possible (moving thousands of them forces a full restyle): the usual
  // changes are deletions (already removed above) and additions at the end.
  const kept = mapDom.order.filter(id=>nextEls.has(id));
  const isPrefix = kept.every((id,i)=>order[i]===id);
  const frag = document.createDocumentFragment();
  if(isPrefix){
    order.slice(kept.length).forEach(id=>frag.appendChild(nextEls.get(id).el));
  } else {
    order.forEach(id=>frag.appendChild(nextEls.get(id).el));
  }
  if(frag.childNodes.length) nodesLayer.appendChild(frag);
  mapDom.nodeEls = nextEls; mapDom.order = order;

  // Small layers: only touch the DOM when their markup changed — any change
  // inside the SVG makes the browser lay out the whole (big) drawing again.
  const {lines, hits} = mapEdgesMarkup(cur);
  const setLayer = (id, markup) => { if(mapDom.layers[id]!==markup){ layer(id).innerHTML = markup; mapDom.layers[id] = markup; } };
  setLayer('map-edges', lines);
  setLayer('map-edge-hits', hits);
  setLayer('map-water', mapWaterMarkup(cur));
  setLayer('map-overlay', mapOverlayMarkup(cur));

  // Re-appending an already placed svg would detach it (→ full restyle).
  if(svg.parentNode!==wrap) wrap.replaceChildren(svg);
}
// ---- Tables on a map ----
// Each map can show a set of tables (whole groups, single tables, combos) as
// buttons under the map; the last rolls stay visible there.
function normMapTablePicks(p){
  p = p || {};
  const arr = x => Array.isArray(x) ? x.filter(v=>typeof v==='string') : [];
  return {groups: arr(p.groups), tables: arr(p.tables), combos: arr(p.combos)};
}
function mapPicks(cur){ return normMapTablePicks(cur && cur.tablePicks); }
function toggleMapTablePick(kind, key){
  updateCurrentMap(m=>{
    const p = normMapTablePicks(m.tablePicks);
    p[kind] = p[kind].includes(key) ? p[kind].filter(x=>x!==key) : [...p[kind], key];
    return {...m, tablePicks:p};
  });
  saveState(); render();
}
// Buttons for the current map: picked groups (in table order), then single tables, then combos.
function mapTableButtons(cur){
  const active = getActive(), p = mapPicks(cur);
  const out = [], seen = new Set();
  p.groups.forEach(g=>{
    const members = active.tables.filter(t=>(t.group||'')===g && !isHelperTable(t.name));
    if(!members.length) return;
    out.push({head:g || 'Ohne Gruppe'});
    members.forEach(t=>{ seen.add(t.id); out.push({kind:'table', id:t.id, label:shortTableLabel(t.name, g)}); });
  });
  const singles = p.tables.map(id=>active.tables.find(t=>t.id===id)).filter(t=>t && !seen.has(t.id));
  if(singles.length){ if(out.length) out.push({head:'Tabellen'}); singles.forEach(t=>out.push({kind:'table', id:t.id, label:t.name})); }
  const combos = p.combos.map(id=>active.combos.find(c=>c.id===id)).filter(Boolean);
  if(combos.length){ out.push({head:'Kombinationen'}); combos.forEach(c=>out.push({kind:'combo', id:c.id, label:c.name})); }
  return out;
}
// "Dungeon: Room Contents" in group "Dungeon" → "Room Contents".
function shortTableLabel(name, group){
  return group && name.toLowerCase().startsWith(group.toLowerCase()+': ') ? name.slice(group.length+2) : name;
}
// Rolling from the map works like the table list: result window + Ergebnisse.
function mapRoll(kind, id){
  if(kind==='table') handleRollTable(id); else handleRollCombo(id);
}
// Open/closed state of the picker survives re-renders (each tick re-renders).
function toggleMapPickerGroupOpen(g, open){
  const cur = ui.mapPickerGroups || [];
  ui.mapPickerGroups = open ? (cur.includes(g) ? cur : [...cur, g]) : cur.filter(x=>x!==g);
}
function renderMapTablePicker(cur){
  const active = getActive(), p = mapPicks(cur);
  if(!active.tables.length) return '';
  // Helper tables ("Hills: ANIMAL 1", "Special: …") are never rolled directly: not offered here.
  const pickable = active.tables.filter(t=>!isHelperTable(t.name));
  const groups = [...new Set(pickable.map(t=>t.group||''))].sort((a,b)=>a.localeCompare(b));
  const check = (on) => checkBox(on);
  const rowStyle = 'display:block;text-align:left;margin:2px 0;font-size:13px;text-decoration:none;color:var(--text);';
  const n = p.groups.length + p.tables.length + p.combos.length;
  const groupRows = groups.map(g=>{
    const members = pickable.filter(t=>(t.group||'')===g);
    const gOn = p.groups.includes(g);
    const singles = gOn ? '' : `<details style="margin-left:22px;" ${(ui.mapPickerGroups||[]).includes(g)?'open':''} ontoggle="toggleMapPickerGroupOpen(${jsStr(g)}, this.open)"><summary class="small-muted" style="cursor:pointer;">einzelne Tabellen</summary>
      ${members.map(t=>`<button class="link-chip" style="${rowStyle}" onclick="toggleMapTablePick('tables','${t.id}')">${check(p.tables.includes(t.id))} ${escapeHtml(t.name)}</button>`).join('')}
    </details>`;
    const picked = gOn ? 0 : members.filter(t=>p.tables.includes(t.id)).length;
    return `<div><button class="link-chip" style="${rowStyle}" onclick="toggleMapTablePick('groups',${jsStr(g)})">${check(gOn)} <b style="color:var(--gold);">${escapeHtml(g||'Ohne Gruppe')}</b> <span class="small-muted">(${members.length}${picked ? `, ${picked} einzeln gewählt` : ''})</span></button>${singles}</div>`;
  }).join('');
  const comboRows = active.combos.length ? `<span class="small-muted" style="margin-top:6px;">Kombinationen</span>`
    + active.combos.map(c=>`<button class="link-chip" style="${rowStyle}" onclick="toggleMapTablePick('combos','${c.id}')">${check(p.combos.includes(c.id))} ${escapeHtml(c.name)}</button>`).join('') : '';
  return `<details class="map-fold" ${ui.mapPickerOpen?'open':''} ontoggle="ui.mapPickerOpen=this.open">
    <summary class="label" style="cursor:pointer;">Tabellen auf dieser Karte${n ? ` (${n})` : ''}</summary>
    <span class="small-muted">Angehakte Gruppen, Tabellen und Kombinationen erscheinen beim Spielen als Knöpfe neben der Karte (am Handy unter „Tabellen“).</span>
    <div style="display:flex;flex-direction:column;gap:2px;margin-top:4px;">${groupRows}${comboRows}</div>
  </details>`;
}

// ---- Karte tab ----
// The map fills the space it gets; everything else sits next to it (wide
// pane: a column) or on top of it (narrow: a sheet from below), so nothing
// scrolls the map out of sight. Which of the two is decided by CSS from the
// width of .map-layout (container query), not by the device.
function mapSideState(){
  if(ui.editingMapNodeId) return 'form';
  if(ui.mapMoveArmedId && !ui.managing) return 'move';
  if(ui.managing) return 'tools';
  if(ui.selectedMapNodeId) return 'node';
  if(ui.mapSheet==='tables') return 'tables';
  return 'idle';
}
function toggleMapSheetTables(){ ui.mapSheet = ui.mapSheet==='tables' ? null : 'tables'; ui.selectedMapNodeId = null; render(); }
function closeMapSide(){ ui.selectedMapNodeId = null; ui.mapSheet = null; ui.mapPlayConnect = false; render(); }
function toggleMapSheetFull(){ ui.mapSheetFull = !ui.mapSheetFull; render(); }

function renderMapTab(){
  const active = getActive();
  const cur = getCurrentMap();
  let html = `<div class="pill-scroll map-head">`;
  html += active.maps.map(m=>`<button class="pill ${cur&&m.id===cur.id?'active':'inactive'}" onclick="setActiveMapId('${m.id}')">${escapeHtml(m.name)}</button>`).join('');
  html += `<button class="icon-btn raised" style="border-radius:999px;" onclick="addMap()" title="Neue Karte">+</button>`;
  if(cur) html += `<span style="margin-left:auto;"></span>
    <button class="btn ${mapSideState()==='tables'?'btn-gold':'btn-raised'} map-tables-btn" style="padding:5px 10px;font-size:13px;" onclick="toggleMapSheetTables()">Tabellen</button>
    <button class="btn ${normMapTime(cur).on?'btn-gold':'btn-raised'}" style="padding:5px 10px;font-size:13px;" onclick="toggleTurnTracker()" title="Zeit-Tracker dieser Karte ein/aus">Zeit</button>`;
  html += `</div>`;

  if(!cur){
    html += `<div class="panel empty"><span>Noch keine Karte angelegt.</span>
      <button class="btn btn-raised" onclick="addMap()">+ Erste Karte anlegen</button></div>`;
    return html;
  }
  html += renderTimeStrip(cur);
  const state = mapSideState();
  html += `<div class="map-layout">
    <div class="panel map-stage" id="map-panel">
      <div class="map-svg-wrap" ${zoomWrapAttrs('map')}></div>
      <div class="row map-zoom" style="gap:4px;">${zoomControlsHtml('map','Ganze Karte zeigen')}</div>
    </div>
    <div class="map-side ${state} ${ui.mapSheetFull ? 'full' : ''}">${renderMapSide(cur, state)}</div>
  </div>`;
  return html;
}

// Contents of the column / sheet.
function renderMapSide(cur, state){
  const grab = `<button class="map-grab" onclick="toggleMapSheetFull()" title="${ui.mapSheetFull ? 'Kleiner' : 'Größer'}" aria-label="Blatt größer/kleiner"></button>`;
  const head = (title, close, cls) => `${grab}<div class="map-side-head"><span class="map-side-title ${cls||''}">${title}</span>${close ? `<button class="icon-btn" onclick="${close}" title="Schließen">✕</button>` : ''}</div>`;
  const hexMode = cur.grid==='hex';

  if(state==='form') return renderMapNodeForm(cur, head);
  if(state==='tools') return renderMapTools(cur, head);
  if(state==='move'){
    const mv = cur.nodes.find(x=>x.id===ui.mapMoveArmedId);
    return head(`${hexMode ? 'Hex' : 'Raum'} verschieben`, 'cancelMoveMapNode()', 'plain')
      + `<div class="map-side-body"><p class="small-muted" style="margin:0;color:var(--gold);">Tippe auf eine freie Stelle der Karte, um ${mv ? escapeHtml(mv.name||'') : (hexMode ? 'das Hex' : 'den Raum')} dorthin zu verschieben. <button class="link-chip" onclick="cancelMoveMapNode()">Abbrechen</button></p></div>`;
  }

  if(state==='node'){
    const n = cur.nodes.find(x=>x.id===ui.selectedMapNodeId);
    if(!n){ ui.selectedMapNodeId = null; return renderMapSide(cur, mapSideState()); }
    const junc = isJunction(n);
    const meta = [junc ? 'Kreuzung' : `${hexMode ? 'Hex' : 'Raum'} ${n.num}`,
      hexMode ? terrainContextLabel({terrain:n.terrain, settlement:n.settlement}) : '',
      hexMode && mapNodeOnLine(cur, 'river', n.id) ? 'River' : '',
      hexMode && mapNodeOnLine(cur, 'road', n.id) ? 'Road' : '',
      areasOn() && n.area ? 'Gebiet: '+n.area : ''].filter(Boolean).join(' · ');
    let body = `<div class="map-side-meta">${escapeHtml(meta)}</div>
      ${(n.desc||'').trim() ? `<div class="map-side-text">${escapeHtml(n.desc)}</div>` : `<p class="small-muted" style="margin:0;">${junc ? 'Keine Notiz.' : 'Noch keine Beschreibung.'}</p>`}`;
    if(!hexMode){
      const edges = cur.edges.filter(e=>e.from===n.id || e.to===n.id).map(e=>{
        const otherId = e.from===n.id ? e.to : e.from;
        const other = cur.nodes.find(x=>x.id===otherId);
        const dir = e.oneway ? (e.from===n.id ? '→' : '←') : '↔';
        const note = e.label ? ` — ${escapeHtml(e.label)}` : '';
        return `<div class="row between map-edge-row">
          <button class="link-chip" style="flex:1;text-align:left;color:var(--text);text-decoration:none;" onclick="startEditMapEdge('${e.id}')">${e.type==='secret' ? 'geheim ' : ''}${dir} ${escapeHtml(other ? mapNodeLabel(other) : '?')}<span class="small-muted">${note}</span></button>
          <button class="x-btn" onclick="deleteMapEdge('${e.id}')" title="Verbindung löschen">✕</button>
        </div>`;
      }).join('');
      body += `<span class="label">Verbindungen</span>${edges || '<p class="small-muted" style="margin:0;">Keine Verbindungen.</p>'}
        ${ui.mapPlayConnect ? `<p class="small-muted" style="margin:0;color:var(--gold);">Tippe den Raum, der verbunden werden soll (leere Stelle = abbrechen).</p>` : ''}`;
    }
    const acts = `<button class="btn btn-gold" onclick="setMarkerHere('${n.id}')" ${cur.markerNodeId===n.id ? 'disabled style="opacity:.5;"' : ''}>${cur.markerNodeId===n.id ? 'Marker ist hier' : 'Marker hierher'}</button>
      <button class="btn btn-raised" onclick="startEditMapNode('${n.id}')">Bearbeiten</button>
      ${hexMode
        ? `<button class="btn btn-raised" onclick="addConnectedRoomAuto('${n.id}')">+ Nachbarfeld</button>`
        : `<button class="btn btn-raised" onclick="armMoveMapNode('${n.id}')">Verschieben</button>
           <button class="btn ${ui.mapPlayConnect?'btn-gold':'btn-raised'}" onclick="togglePlayConnect()">Verbinden</button>
           <button class="btn btn-raised" onclick="addConnectedRoomAuto('${n.id}','junction')">+ Kreuzung</button>`}`;
    return head(escapeHtml(n.name || (hexMode ? 'Hex '+n.num : junc ? 'Kreuzung' : 'Raum '+n.num)), 'closeMapSide()')
      + `<div class="map-side-body">${body}</div><div class="map-side-acts">${acts}</div>`;
  }

  // idle / tables: the map itself – description and its tables.
  const btns = mapTableButtons(cur);
  const tables = btns.length
    ? btns.map(b=>b.head ? `<span class="label map-tables-head">${escapeHtml(b.head)}</span>`
        : `<button class="btn btn-raised map-roll-btn" onclick="mapRoll('${b.kind}','${b.id}')">${escapeHtml(b.label)}</button>`).join('')
    : `<p class="small-muted" style="margin:0;">Noch keine Tabellen für diese Karte. Im Bearbeiten-Modus unter „Tabellen auf dieser Karte“ auswählen.</p>`;
  const hint = cur.nodes.length===0
    ? (hexMode ? 'Noch keine Hexes – tippe in die Karte, um das erste anzulegen.' : 'Noch keine Räume – tippe in die Karte, um den ersten anzulegen.')
    : (hexMode ? 'Hex antippen = Details' : 'Raum antippen = Details, dann leere Stelle = verbundener neuer Raum');
  return head(escapeHtml(cur.name), state==='tables' ? 'closeMapSide()' : '')
    + `<div class="map-side-body">
      ${(cur.description||'').trim() ? `<div class="map-side-text muted">${escapeHtml(cur.description)}</div>` : ''}
      <span class="label">Tabellen dieser Karte</span>
      <div class="map-tables">${tables}</div>
      <p class="small-muted map-hint" style="margin:0;">${hint}</p>
    </div>`;
}

// Edit mode: brushes on top (always in view), map settings folded below.
function renderMapTools(cur, head){
  const hexMode = cur.grid==='hex';
  const brushHint = ui.mapBrush
    ? (ui.mapBrush==='__delete' ? 'Hex antippen = löschen'
      : (ui.mapBrush==='river' || ui.mapBrush==='road') ? (ui.mapLineId ? 'nächstes Hex = verlängern, letztes nochmal = fertig' : 'erstes Hex antippen')
      : 'leere Stelle = neues Hex, Hex = anwenden'+(ui.mapBrush.startsWith('set:') || ui.mapBrush==='ov:lake' ? ' (nochmal = entfernen)' : ''))
    : (hexMode ? 'Kein Pinsel: Hex antippen = bearbeiten, leere Stelle = neues Hex' : `Raum antippen = bearbeiten, leere Stelle = ${ui.mapNewKind==='junction' ? 'neue Kreuzung' : 'neuer Raum'}`);
  const title = ui.mapBrush ? `Pinsel: <b style="color:var(--gold);font-weight:normal;">${escapeHtml(brushLabel(ui.mapBrush))}</b>` : (hexMode ? 'Pinsel' : 'Werkzeuge');
  let body = `<p class="small-muted" style="margin:0;">${brushHint}${ui.mapBrush ? ` · <button class="link-chip" onclick="setMapBrush('${ui.mapBrush}')">Pinsel aus</button>` : ''}</p>`;
  if(ui.mapMoveArmedId) body += `<p class="small-muted" style="margin:0;color:var(--gold);">Tippe auf die Karte, um ${hexMode ? 'das Hex' : 'den Raum'} dorthin zu verschieben. <button class="link-chip" onclick="cancelMoveMapNode()">Abbrechen</button></p>`;
  if(hexMode) body += renderTerrainPalette(ui.mapBrush, 'setMapBrush', true);
  else {
    const connectLabel = ui.mapConnectFrom==='PENDING' ? 'Ersten Raum tippen…' : (ui.mapConnectFrom ? 'Zweiten Raum tippen…' : 'Verbinden');
    const jn = ui.mapNewKind==='junction';
    body += `<div class="row wrap" style="gap:6px;align-items:center;">
      <span class="small-muted">Neu:</span>
      <div class="mode-toggle" style="width:auto;">
        <button style="padding:6px 10px;font-size:12px;${!jn?'background:var(--gold);color:var(--bg);':''}" onclick="setMapNewKind('room')">Raum</button>
        <button style="padding:6px 10px;font-size:12px;${jn?'background:var(--gold);color:var(--bg);':''}" onclick="setMapNewKind('junction')">Kreuzung</button>
      </div>
    </div>
    <div class="row wrap" style="gap:6px;">
      <button class="btn btn-raised" style="padding:6px 10px;font-size:12px;" onclick="addMapNode()">+ Raum</button>
      <button class="btn ${ui.mapConnectFrom?'btn-gold':'btn-raised'}" style="padding:6px 10px;font-size:12px;" onclick="toggleMapConnectMode()">${connectLabel}</button>
    </div>`;
  }
  if(areasOn()) body += `<div style="display:flex;flex-direction:column;gap:4px;">
      <span class="label">Gebiet-Pinsel</span>
      <span class="small-muted">Begegnungstabelle, z.B. New Pictland – solange ausgefüllt, bekommt jedes angetippte Hex dieses Gebiet.</span>
      <div class="row" style="gap:6px;">
        <input type="text" list="area-table-names" value="${escapeHtml(ui.mapAreaBrush||'')}" oninput="onMapAreaBrushInput(this)" onchange="render()" placeholder="Gebiet… (leer = aus)" style="flex:1;">
        ${ui.mapAreaBrush ? `<button class="icon-btn raised" title="Gebiet-Pinsel aus" onclick="ui.mapAreaBrush=''; render();">✕</button>` : ''}
      </div>
      ${areaDatalistHtml()}
    </div>`;
  body += `<details class="map-fold" ${ui.mapSettingsOpen?'open':''} ontoggle="ui.mapSettingsOpen=this.open">
      <summary class="label">Karte</summary>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
        <input type="text" value="${escapeHtml(cur.name)}" placeholder="Kartenname" oninput="onMapNameInput(this)" onchange="render()">
        <textarea class="grow-text" rows="2" placeholder="Beschreibung der Karte…" oninput="onMapDescInput(this)">${escapeHtml(cur.description)}</textarea>
        <div class="row wrap" style="gap:8px;align-items:center;">
          <span class="small-muted">Raster:</span>
          <div class="mode-toggle" style="width:auto;">
            <button style="padding:6px 10px;font-size:12px;${cur.grid==='none'?'background:var(--gold);color:var(--bg);':''}" onclick="setMapGridType('none')">Kein Raster</button>
            <button style="padding:6px 10px;font-size:12px;${cur.grid==='square'?'background:var(--gold);color:var(--bg);':''}" onclick="setMapGridType('square')">Quadrate</button>
            <button style="padding:6px 10px;font-size:12px;${cur.grid==='hex'?'background:var(--gold);color:var(--bg);':''}" onclick="setMapGridType('hex')">Hex</button>
          </div>
        </div>
        ${cur.grid!=='none' ? `<div class="row" style="gap:8px;align-items:center;"><span class="small-muted">Größe</span><input type="range" min="24" max="64" value="${cur.gridSize}" oninput="onMapGridSizeInput(this)" onchange="onMapGridSizeInput(this,true)" style="flex:1;"></div>` : ''}
        ${hexMode ? `<button class="btn btn-raised" style="padding:6px 10px;font-size:12px;align-self:flex-start;" onclick="addMapNode()">+ Hex</button>` : ''}
      </div>
    </details>
    ${renderTimeSettings(cur)}
    ${renderMapTablePicker(cur)}
    <button class="btn btn-outline-wax" style="padding:6px 10px;font-size:12px;align-self:flex-start;" onclick="deleteMap('${cur.id}')">Karte löschen</button>`;
  return head(title, '', 'plain') + `<div class="map-side-body">${body}</div>`;
}

// Editing a hex / room: in the column (or sheet) next to the map, not as a
// window over it – the map stays visible. Same form while playing and in edit mode.
function renderMapNodeForm(cur, head){
  const d = ui.mapNodeDraft, id = ui.editingMapNodeId;
  const hexMode = cur.grid==='hex';
  const junc = !hexMode && d.kind==='junction';
  const kindToggle = hexMode ? '' : `<div class="mode-toggle" style="width:auto;align-self:flex-start;">
      <button style="padding:6px 12px;font-size:12px;${!junc?'background:var(--gold);color:var(--bg);':''}" onclick="ui.mapNodeDraft.kind='room'; render();">Raum</button>
      <button style="padding:6px 12px;font-size:12px;${junc?'background:var(--gold);color:var(--bg);':''}" onclick="ui.mapNodeDraft.kind='junction'; render();">Kreuzung</button>
    </div>`;
  const body = `${kindToggle}<div class="row" style="gap:8px;">
      ${junc ? '' : `<input type="text" inputmode="numeric" pattern="[0-9]*" value="${escapeHtml(d.num)}" oninput="ui.mapNodeDraft.num=this.value;" style="width:64px;" placeholder="Nr.">`}
      <input type="text" value="${escapeHtml(d.name)}" oninput="ui.mapNodeDraft.name=this.value;" placeholder="${hexMode ? 'Name des Hex' : junc ? 'Name (optional)' : 'Name des Raums'}" style="flex:1;min-width:0;">
    </div>
    <textarea class="grow-text" rows="${junc ? 2 : 5}" placeholder="${junc ? 'Notiz (optional)' : 'Beschreibung, Fallen, Inhalt…'}" oninput="ui.mapNodeDraft.desc=this.value;">${escapeHtml(d.desc)}</textarea>
    ${hexMode ? `<span class="label">Gelände · ${escapeHtml(d.terrain && TERRAIN_BY_ID[d.terrain] ? TERRAIN_BY_ID[d.terrain].label : 'keins')}</span>
    ${renderTerrainPalette(d.terrain, 'setMapNodeDraftTerrain')}
    <span class="label">Auf dem Hex</span>
    ${renderSettlementChoice(d.settlement)}
    <div class="row wrap" style="gap:6px;">
      <button class="btn ${d.lake?'btn-gold':'btn-raised'}" style="padding:6px 10px;font-size:12px;" onclick="ui.mapNodeDraft.lake=!ui.mapNodeDraft.lake; render();">${checkBox(d.lake)} Lake</button>
      ${mapNodeOnLine(cur, 'river', id) ? `<button class="btn btn-outline-wax" style="padding:6px 10px;font-size:12px;" onclick="removeLinesAtNode('river','${id}')">River hier entfernen</button>` : ''}
      ${mapNodeOnLine(cur, 'road', id) ? `<button class="btn btn-outline-wax" style="padding:6px 10px;font-size:12px;" onclick="removeLinesAtNode('road','${id}')">Road hier entfernen</button>` : ''}
    </div>` : junc ? '' : `
    <div class="row between"><span class="small-muted">Größe</span><span class="small-muted" id="mapNodeRVal">${d.r}</span></div>
    <input type="range" min="10" max="40" value="${d.r}" oninput="ui.mapNodeDraft.r=this.value; document.getElementById('mapNodeRVal').textContent=this.value;">`}
    ${areasOn() ? `<span class="label">Gebiet</span>
    <input type="text" list="area-table-names" value="${escapeHtml(d.area||'')}" oninput="ui.mapNodeDraft.area=this.value;" placeholder="Begegnungstabelle, z.B. New Pictland">
    ${areaDatalistHtml()}` : ''}`;
  const acts = `<button class="btn btn-outline-wax" onclick="deleteMapNode('${id}')" title="${hexMode ? 'Hex' : 'Raum'} löschen">Löschen</button>
    <button class="btn btn-raised" onclick="cancelMapNodeModal(); armMoveMapNode('${id}')">Verschieben</button>
    <button class="btn btn-gold" style="margin-left:auto;" onclick="saveMapNode()">Speichern</button>`;
  return head(`${hexMode ? 'Hex' : junc ? 'Kreuzung' : 'Raum'} bearbeiten`, 'cancelMapNodeModal()', 'plain')
    + `<div class="map-side-body">${body}</div><div class="map-side-acts">${acts}</div>`;
}

// The phone layout: the map gets the height left on screen, so the page
// doesn't scroll past it. (On the PC the pane gives it its height.)
function sizeMapLayout(){
  const el = document.querySelector('.map-layout');
  if(!el) return;
  if(el.closest('.desk')){ padMapForSheet(); return; }
  const nav = document.querySelector('.navbar-bottom');
  const navH = nav && getComputedStyle(nav).display!=='none' ? nav.offsetHeight : 0;
  const top = el.getBoundingClientRect().top + window.scrollY;
  const main = document.getElementById('main');
  const below = Math.max(navH + 10, main ? parseFloat(getComputedStyle(main).paddingBottom)||0 : 0);
  const h = Math.max(320, window.innerHeight - top - below);
  document.documentElement.style.setProperty('--map-h', h+'px');
  padMapForSheet();
}
// With a sheet over the map, the map gets room below so every hex can be
// scrolled above the sheet.
function padMapForSheet(){
  const wrap = document.getElementById('map-wrap'), side = document.querySelector('.map-side');
  if(!wrap) return;
  const covers = side && getComputedStyle(side).position==='absolute' && getComputedStyle(side).display!=='none';
  const pad = covers ? side.offsetHeight+'px' : '';
  if(wrap.style.paddingBottom!==pad) wrap.style.paddingBottom = pad;
}
// A tapped hex that ends up under the sheet moves into the visible part.
function revealMapNode(id){
  const wrap = document.getElementById('map-wrap'), side = document.querySelector('.map-side');
  const cur = getCurrentMap();
  const n = cur && cur.nodes.find(x=>x.id===id);
  if(!wrap || !side || !n || !mapDom) return;
  if(getComputedStyle(side).position!=='absolute') return;   // column next to the map: nothing covers it
  const svg = mapDom.svg, vb = svg.viewBox.baseVal;
  const px = svg.clientWidth / vb.width;
  const x = (n.x - vb.x) * px, y = (n.y - vb.y) * px;
  const visibleH = wrap.clientHeight - side.offsetHeight;
  if(y - wrap.scrollTop > visibleH - 30 || y - wrap.scrollTop < 20 || x - wrap.scrollLeft < 0 || x - wrap.scrollLeft > wrap.clientWidth){
    wrap.scrollTo({left: Math.max(0, x - wrap.clientWidth/2), top: Math.max(0, y - visibleH/2), behavior:'smooth'});
  }
}
function setMapNodeDraftTerrain(id){ ui.mapNodeDraft.terrain = id==='__clear' ? null : id; render(); }
function setMapNodeDraftSettlement(id){ ui.mapNodeDraft.settlement = (id==='__clear' || ui.mapNodeDraft.settlement===id) ? null : id; render(); }
// Row of hex swatches; `current` is highlighted, clicking calls handler(id).
// '__clear' = none. withSettlements adds City/Town brushes ('set:city', ...).
function renderTerrainPalette(current, handler, withSettlements){
  const swatch = (id, label, swatchId, on) => `<button title="${escapeHtml(label)}" onclick="${handler}('${id}')"
      style="border-radius:8px;padding:2px;border:2px solid ${on?'var(--gold)':'transparent'};background:${on?'var(--panel-raised)':'transparent'};line-height:0;">
      ${terrainSwatchSvg(swatchId, 34)}</button>`;
  // River and Lake are overlays now (brushes below); the old full-hex tiles only
  // stay visible in a field's dialog if that field still uses one.
  const items = [{id:'__clear', label: withSettlements ? 'Gelände, Siedlung & Lake entfernen' : 'Kein Gelände'},
    ...TERRAINS.filter(t=>!OVERLAY_TERRAINS.has(t.id) || (!withSettlements && current===t.id))];
  // Brush bar: no brush = nothing highlighted. Field dialog: no terrain = "Kein Gelände".
  let html = items.map(t=>swatch(t.id, t.label, t.id==='__clear' ? null : t.id, (withSettlements ? current : (current||'__clear'))===t.id)).join('');
  if(!withSettlements) return `<div class="row wrap" style="gap:4px;">${html}</div>`;
  // Brush bar: three labelled groups; overlays and tools get their name next to the icon.
  const chip = (id, label, icon, on, danger) => `<button onclick="${handler}('${id}')" class="row brush-chip" style="border-color:${on ? (danger?'var(--wax)':'var(--gold)') : 'var(--border)'};background:${on?'var(--panel-raised)':'transparent'};">${icon}<span>${escapeHtml(label)}</span></button>`;
  const onTop = SETTLEMENTS.map(st=>chip('set:'+st.id, st.label, terrainSwatchSvg(st.id, 28), current==='set:'+st.id))
    .concat(chip('ov:lake', 'Lake', waterIconSvg('ov:lake', 28), current==='ov:lake')).join('');
  const tools = chip('river', 'River', waterIconSvg('river', 28), current==='river')
    + chip('road', 'Road', waterIconSvg('road', 28), current==='road')
    + chip('__delete', 'Löschen', `<span style="width:28px;display:inline-flex;justify-content:center;">${icon('trash-2',20)}</span>`, current==='__delete', true);
  const group = (label, inner) => `<div style="display:flex;flex-direction:column;gap:4px;"><span class="small-muted" style="font-size:11px;letter-spacing:0.05em;text-transform:uppercase;">${label}</span><div class="row wrap" style="gap:4px;">${inner}</div></div>`;
  return `<div style="display:flex;flex-direction:column;gap:8px;">
    ${group('Gelände', html)}
    ${group('Auf dem Hex', onTop)}
    ${group('Linien & Werkzeuge', tools)}
  </div>`;
}
function renderSettlementChoice(current){
  const opts = [{id:'__clear', label:'Keine'}, ...SETTLEMENTS];
  return `<div class="row wrap" style="gap:4px;">${opts.map(s=>{
    const on = (current||'__clear')===s.id;
    return `<button onclick="setMapNodeDraftSettlement('${s.id}')" class="row" style="gap:6px;border-radius:8px;padding:2px 8px 2px 2px;border:2px solid ${on?'var(--gold)':'var(--border)'};background:${on?'var(--panel-raised)':'transparent'};color:var(--text);font-size:13px;">
      ${terrainSwatchSvg(s.id==='__clear' ? null : s.id, 28)}${escapeHtml(s.label)}</button>`;
  }).join('')}</div>`;
}
function renderMapEdgeModal(){
  const d = ui.mapEdgeDraft;
  const isNew = ui.editingMapEdgeId==='new';
  const cur = getCurrentMap();
  const fromNode = cur && cur.nodes.find(n=>n.id===d.from);
  const toNode = cur && cur.nodes.find(n=>n.id===d.to);
  return `<div class="modal-overlay"><div class="modal-sheet">
    <div class="row between"><span class="label" style="color:var(--gold);">${isNew?'Neue Verbindung':'Verbindung bearbeiten'}</span>
      <button class="icon-btn" onclick="cancelMapEdgeModal()">✕</button></div>
    <span class="small-muted">${escapeHtml(fromNode?fromNode.name:'?')} → ${escapeHtml(toNode?toNode.name:'?')}</span>
    <div class="mode-toggle">
      <button style="${d.type==='open'?'background:var(--gold);color:var(--bg);':''}" onclick="setMapEdgeDraftType('open')">Offen</button>
      <button style="${d.type==='secret'?'background:var(--gold);color:var(--bg);':''}" onclick="setMapEdgeDraftType('secret')">Geheim</button>
    </div>
    <input type="text" maxlength="40" value="${escapeHtml(d.label||'')}" oninput="ui.mapEdgeDraft.label=this.value;" placeholder="Kurztext auf der Karte (z. B. Pit Trap, Treppe ↓)">
    <textarea class="grow-text" rows="4" placeholder="Beschreibung: Länge, Fallen, Details…" oninput="ui.mapEdgeDraft.desc=this.value;">${escapeHtml(d.desc||'')}</textarea>
    <button class="row between" style="border-radius:10px;padding:10px 12px;background:${d.oneway?'var(--panel-raised)':'transparent'};border:1px solid ${d.oneway?'var(--gold)':'var(--border)'};color:var(--text);" onclick="toggleMapEdgeDraftOneway()">
      <span>Einbahn (nur ${escapeHtml(fromNode?fromNode.name:'?')} → ${escapeHtml(toNode?toNode.name:'?')})</span>${d.oneway?'<span style="color:var(--gold);">✓</span>':''}
    </button>
    <div class="row">
      ${!isNew ? `<button class="btn btn-outline-wax" onclick="deleteMapEdge('${ui.editingMapEdgeId}')">Löschen</button>` : ''}
      <button class="btn btn-gold" style="flex:1;" onclick="saveMapEdge()">✓ Speichern</button>
    </div>
  </div></div>`;
}
