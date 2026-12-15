// Text tab: journal entries in plain text with a little Markdown.
// Shown formatted; tapping the text turns the entry into a text field with
// the cursor at the tapped line, tapping elsewhere shows it formatted again.
//
// Markdown: "# " / "## " headings, **bold**, *italic*, "- " points,
// "1. " numbered points, "- [ ] " / "- [x] " tick boxes (tappable),
// "> " set-off block, "---" a line; [[Name]] links as before.

function renderNotesTab(){
  const active = getActive();
  let html = `<div class="row between">
    <span class="label">Text</span>
    <button class="btn btn-gold" style="padding:4px 8px;font-size:12px;" onclick="addJournalEntry()">+ Neuer Eintrag</button>
  </div>`;
  if(active.journal.length===0){
    html += `<div class="panel empty"><span>Noch keine Einträge.</span>
      <button class="btn btn-raised" onclick="addJournalEntry()">+ Ersten Eintrag anlegen</button></div>`;
    return html;
  }
  html += active.journal.map(entry=>{
    let content = '';
    if(!entry.collapsed){
      if(ui.journalEditingId===entry.id){
        content = `<div style="display:flex;flex-direction:column;gap:8px;">
          <textarea id="journal-content-textarea-${entry.id}" class="journal-edit" rows="4"
            placeholder="Text… # Überschrift · **fett** · *kursiv* · - Punkt · - [ ] Kästchen · > Zitat · --- Linie · [[Name]] verlinkt"
            oninput="onJournalValueInput('${entry.id}',this); autoGrow(this);"
            onkeydown="if(event.key==='Escape'){this.blur();}"
            onblur="onJournalEditBlur(event)">${escapeHtml(entry.value)}</textarea>
          <div class="row">
            <button class="btn btn-raised" style="padding:6px 10px;font-size:12px;" onpointerdown="event.preventDefault()" onclick="openLinkPicker('journal','${entry.id}')">Verlinken</button>
            <button class="btn btn-raised" style="margin-left:auto;padding:6px 12px;font-size:13px;" onclick="finishEditJournalContent()">✓ Fertig</button>
          </div>
        </div>`;
      } else {
        content = `<div class="journal-md" onclick="startJournalEditAt('${entry.id}', event)" title="Antippen zum Bearbeiten">${
          (entry.value||'').trim() ? renderJournalMarkdown(entry.value, entry.id) : `<p class="small-muted" data-line="0">Leer – antippen zum Schreiben.</p>`}</div>`;
      }
    }
    return `<div class="panel" id="journal-${entry.id}">
      <div class="row between">
        <button class="row" style="flex:1;text-align:left;" onclick="toggleJournalCollapse('${entry.id}')">
          <span style="color:var(--text-faint);">${entry.collapsed?'▶':'▼'}</span>
          <input type="text" value="${escapeHtml(entry.title)}" placeholder="Titel…" oninput="onJournalTitleInput('${entry.id}',this)" onclick="event.stopPropagation()" style="flex:1;background:none;border:none;font-weight:600;color:var(--gold);padding:2px 0;">
        </button>
        <button class="x-btn" onclick="deleteJournalEntry('${entry.id}')" title="Eintrag löschen">${icon('trash-2',17)}</button>
      </div>
      ${content}
    </div>`;
  }).join('');
  return html;
}

// ---- Markdown → HTML ----
// Every block carries data-line (its first line in the text), so a tap can
// put the cursor there.
function journalInline(s){
  return renderLinkedText(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
}
function renderJournalMarkdown(text, entryId){
  const lines = String(text||'').split('\n');
  const out = [];
  let i = 0;
  const listItem = (l, n) => {
    const box = l.match(/^\s*[-*]\s+\[([ xX])\]\s?(.*)$/);
    if(box){
      const done = box[1]!==' ';
      return `<li class="md-check ${done?'done':''}" data-line="${n}"><button class="md-box" onclick="toggleJournalCheck('${entryId}',${n})" aria-label="${done?'Erledigt':'Offen'}">${checkBox(done)}</button><span>${journalInline(box[2])}</span></li>`;
    }
    return `<li data-line="${n}">${journalInline(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''))}</li>`;
  };
  while(i < lines.length){
    const l = lines[i];
    if(!l.trim()){ i++; continue; }
    let m;
    if((m = l.match(/^(#{1,2})\s+(.*)$/))){
      out.push(`<div class="md-h${m[1].length}" data-line="${i}">${journalInline(m[2])}</div>`); i++; continue;
    }
    if(/^\s*(-{3,}|\*{3,})\s*$/.test(l)){ out.push(`<hr class="md-hr" data-line="${i}">`); i++; continue; }
    if(/^\s*>/.test(l)){
      const start = i, parts = [];
      while(i < lines.length && /^\s*>/.test(lines[i])){ parts.push(journalInline(lines[i].replace(/^\s*>\s?/, ''))); i++; }
      out.push(`<blockquote class="md-quote" data-line="${start}">${parts.join('<br>')}</blockquote>`); continue;
    }
    if(/^\s*[-*]\s+/.test(l)){
      const items = [];
      while(i < lines.length && /^\s*[-*]\s+/.test(lines[i])){ items.push(listItem(lines[i], i)); i++; }
      out.push(`<ul class="md-list">${items.join('')}</ul>`); continue;
    }
    if(/^\s*\d+[.)]\s+/.test(l)){
      const start = (l.match(/^\s*(\d+)/)||[])[1] || 1, items = [];
      while(i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])){ items.push(listItem(lines[i], i)); i++; }
      out.push(`<ol class="md-list" start="${start}">${items.join('')}</ol>`); continue;
    }
    // Paragraph: lines up to an empty line or another block, line breaks kept.
    const start = i, parts = [];
    while(i < lines.length && lines[i].trim() && !/^(#{1,2}\s|\s*>|\s*[-*]\s+|\s*\d+[.)]\s+|\s*(-{3,}|\*{3,})\s*$)/.test(lines[i])){
      parts.push(`<span data-line="${i}">${journalInline(lines[i])}</span>`); i++;
    }
    out.push(`<p class="md-p" data-line="${start}">${parts.join('<br>')}</p>`);
  }
  return out.join('');
}

// ---- Editing ----
function addJournalEntry(){
  const id = uid();
  updateActive(camp=>({...camp, journal: [{id, title:'', value:'', collapsed:false}, ...camp.journal]}));
  ui.journalEditingId = id; ui.journalCaretLine = 0;
  saveState(); render();
  focusJournalEditor(id);
}
// Tap on the formatted text: edit with the cursor at the start of that line.
// Links and tick boxes keep their own action.
function startJournalEditAt(id, evt){
  if(evt && evt.target.closest('button, a, input')) return;
  const hit = evt && evt.target.closest('[data-line]');
  ui.journalEditingId = id;
  ui.journalCaretLine = hit ? parseInt(hit.dataset.line, 10) || 0 : null;
  render();
  focusJournalEditor(id);
}
function focusJournalEditor(id){
  const el = document.getElementById('journal-content-textarea-'+id);
  if(!el) return;
  autoGrow(el);
  let pos = el.value.length;
  if(ui.journalCaretLine!=null){
    const lines = el.value.split('\n');
    pos = lines.slice(0, ui.journalCaretLine).reduce((n, l)=>n + l.length + 1, 0);
    pos = Math.min(pos + (lines[ui.journalCaretLine]||'').length, el.value.length);   // end of the tapped line
  }
  el.focus({preventScroll:true});
  el.setSelectionRange(pos, pos);
}
// Tapping elsewhere ends editing; the text is saved while typing.
// With a mouse the field loses focus on mousedown: closing it right away would
// re-render the page under the pressed button (a die, a table) and swallow the
// click. So the editor closes only once the button is released and its click is done.
let journalPointerDown = false;
document.addEventListener('pointerdown', ()=>{ journalPointerDown = true; }, true);
document.addEventListener('pointerup', ()=>{ journalPointerDown = false; }, true);
document.addEventListener('pointercancel', ()=>{ journalPointerDown = false; }, true);
function onJournalEditBlur(evt){
  if(ui.linkPicker) return;   // choosing a link keeps the entry open
  const end = ()=>{ if(ui.journalEditingId && !document.activeElement?.closest?.('.journal-edit')) finishEditJournalContent(); };
  if(!journalPointerDown){ setTimeout(end, 0); return; }
  const after = ()=>{ document.removeEventListener('pointerup', after, true); document.removeEventListener('pointercancel', after, true); setTimeout(end, 0); };
  document.addEventListener('pointerup', after, true);
  document.addEventListener('pointercancel', after, true);
}
function finishEditJournalContent(){ ui.journalEditingId = null; ui.journalCaretLine = null; saveState(); render(); }
function toggleJournalCheck(id, line){
  updateActive(camp=>({...camp, journal: camp.journal.map(j=>{
    if(j.id!==id) return j;
    const lines = String(j.value||'').split('\n');
    if(lines[line]!=null) lines[line] = lines[line].replace(/\[([ xX])\]/, (w, c)=>c===' ' ? '[x]' : '[ ]');
    return {...j, value: lines.join('\n')};
  })}));
  saveState(); render();
}
function toggleJournalCollapse(id){
  updateActive(camp=>({...camp, journal: camp.journal.map(j=>j.id===id?{...j, collapsed:!j.collapsed}:j)}));
  saveState(); render();
}
function onJournalTitleInput(id, el){
  updateActive(camp=>({...camp, journal: camp.journal.map(j=>j.id===id?{...j, title:el.value}:j)}));
  saveState();
}
function onJournalValueInput(id, el){
  updateActive(camp=>({...camp, journal: camp.journal.map(j=>j.id===id?{...j, value:el.value}:j)}));
  saveState();
}
function deleteJournalEntry(id){
  updateActive(camp=>({...camp, journal: camp.journal.filter(j=>j.id!==id)}));
  if(ui.journalEditingId===id) ui.journalEditingId=null;
  saveState(); render();
}
