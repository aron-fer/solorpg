// Enemy statblocks from many book formats, read into one set of short keys.
//   Hyperborea   "Ape-Man: #E 1d6 | AL N | MV 30 | AC 8 | HD 1+2 | … | Special: Climb: …"
//   OSE          "AC 7 [12], HD 1 (4hp), Att 1 × weapon (1d6), THAC0 19 [0], MV 120' (40'), SV D12 …"
//   Dolmenwood   "Level 4 AC 14 HP 4d8 (18) Saves D10 R11 … / Attacks … / Speed 40 Morale 9 XP 180"
//   Into the …   "• Defense: As Chain • Hit Dice: 1HD • Hit Points: 4 • Damage: Slam 1d2 …"
//   Swyvers      "HD:3+1 / DEF:as Weapon +2 / ARM:Boiled Leather / MRL:11 / ATK:+2(…) / 2d4 APPEARING"
// A label is a short code (case as written: "AC", "MOV") or a word that starts
// with a capital ("Hit Dice", "HIT DICE"). Each maps to a key; anything else
// written as "Key value | Key value" keeps its own name (e.g. "Hate 3").
// Lines that aren't stats ("• Camouflage: …", "Behaviour …") become specials,
// lines before the first stat line are name and description.

const SB_CODES = {
  '#E':'#E', 'NA':'#E', 'AL':'AL', 'SZ':'SZ', 'MV':'MV', 'MOV':'MV', 'Mv':'MV', 'DX':'DX',
  'AC':'AC', 'DEF':'AC', 'ARM':'ARM', 'HD':'HD', 'HP':'HP', 'FA':'FA', 'CA':'CA',
  '#A':'#A', 'ATK':'#A', 'Atk':'#A', 'Att':'#A', 'DMG':'D', 'Dmg':'D', 'SV':'SV', 'Sv':'SV',
  'ML':'ML', 'MRL':'ML', 'XP':'XP', 'TC':'TC', 'TT':'TC', 'INI':'INI', 'Init':'INI', 'THAC0':'THAC0',
};
const SB_WORDS = [
  ['number appearing','#E'], ['no. appearing','#E'], ['appearing','#E'], ['quantity','#E'], ['encounters','#E'],
  ['alignment','AL'], ['size','SZ'], ['movement','MV'], ['move','MV'], ['speed','MV'],
  ['armour class','AC'], ['armor class','AC'], ['defense','AC'], ['defence','AC'], ['armour','ARM'], ['armor','ARM'],
  ['hit dice','HD'], ['attribute level','Attribute Level'], ['level','HD'], ['hit points','HP'], ['endurance','HP'],
  ['attacks','#A'], ['attack','#A'], ['damage','D'], ['saving throws','SV'], ['saving throw','SV'], ['saves','SV'], ['save','SV'],
  ['morale','ML'], ['experience','XP'], ['treasure type','TC'], ['treasure','TC'], ['hoard','TC'], ['initiative','INI'],
];
// Descriptive lines kept with the specials ("Behaviour Ruthless, hateful" → "Behaviour: Ruthless, hateful").
const SB_INFO_RE = /^(Behaviou?r|Speech|Possessions|Languages?|Habitat|Intelligence|Lair)\b\s*:?\s+/i;
const SB_SPECIALS_RE = /(?:^|\||\n|\s)\s*(?:Specials?|Special Abilities)\s*:\s*([\s\S]*)$/i;
const SB_LABEL_RE = (()=>{
  const esc = s=>s.replace(/[.*+?^${}()|[\]\\#]/g,'\\$&');
  const ci = s=>s.split('').map(ch=> /[a-z]/i.test(ch) ? `[${ch.toLowerCase()}${ch.toUpperCase()}]` : ch===' ' ? '\\s+' : esc(ch)).join('');
  const codes = Object.keys(SB_CODES).sort((a,b)=>b.length-a.length).map(esc).join('|');
  const words = SB_WORDS.map(w=>w[0]).sort((a,b)=>b.length-a.length).map(ci).join('|');
  // The one-letter D only before dice, "(…)" or "by/per/as …" — "D10" in saves is no label.
  return new RegExp(`(^|[\\s|;,•])(?:(${codes})|(?=[A-Z])(${words})|(D)(?=\\s+(?:[\\d(]|by |per |as )))(?=\\s*:|\\s|$)`, 'g');
})();
const SB_WORD_KEY = new Map(SB_WORDS.map(([w,k])=>[w.replace(/\s+/g,' '), k]));
function sbKeyOf(m){
  if(m[2]) return SB_CODES[m[2]];
  if(m[3]) return SB_WORD_KEY.get(m[3].toLowerCase().replace(/\s+/g,' '));
  return 'D';
}
// Labels in one line: [{at, end, k}] ("at" is where the label starts).
function sbLabels(line){
  SB_LABEL_RE.lastIndex = 0;
  return [...line.matchAll(SB_LABEL_RE)].map(m=>({at: m.index + m[1].length, end: m.index + m[0].length, k: sbKeyOf(m)}));
}
const SB_CUSTOM_RE = /^([A-Z][\w.'’\/-]{0,15}(?: [A-Z][\w.'’\/-]{0,15})?)\s*:?\s+(\S.*)$/;
function sbStartsWithLabel(line){
  const l = sbLabels(line);
  return l.length && l[0].at===0;
}
// "Key value" pieces of a "|" line with a name of our own ("Hate 3"): short ones only.
function sbCustom(seg){ seg = seg.trim(); return seg.length<=40 ? SB_CUSTOM_RE.exec(seg) : null; }
function sbIsStatLine(line){
  if(sbStartsWithLabel(line)) return true;
  const segs = line.split('|').map(x=>x.trim()).filter(Boolean);
  return segs.length>=2 && !!sbCustom(segs[0]) && segs.filter(x=>sbCustom(x) || sbStartsWithLabel(x)).length*2 >= segs.length;
}
const sbClean = v => v.replace(/^[\s:|,;]+|[\s|]+$/g,'');
const sbTidy = v => v.replace(/[\s|,;]+$/g,'');
// One stat line into stats. Text before the first label continues the stat before it.
function sbReadStatLine(line, stats){
  const add = (k, v) => stats.push({k, v: sbClean(v)});
  const more = v => { v = sbClean(v); if(!v) return; if(stats.length) stats[stats.length-1].v = (stats[stats.length-1].v+' '+v).trim(); };
  const parts = line.includes('|') ? line.split('|') : [line];
  parts.forEach(part=>{
    const labels = sbLabels(part);
    const head = labels.length ? part.slice(0, labels[0].at) : part;
    const custom = line.includes('|') && sbClean(head) && sbCustom(sbClean(head));
    if(custom) add(custom[1], custom[2]); else more(head);
    labels.forEach((l,i)=> add(l.k, part.slice(l.end, i+1<labels.length ? labels[i+1].at : part.length)));
  });
}
function parseEnemyStatblock(raw){
  let text = String(raw||'').replace(/\r/g,'')
    .replace(/(\w)-\n\s*(\w)/g,'$1$2')                           // hyphenated line breaks from the PDF
    .replace(/(^|\n)([ \t]*)(\S+)[ \t]+APPEARING\b/gi, '$1$2#E $3');   // Swyvers: "2d4 APPEARING"
  // An explicit "Special:" takes the rest; one ability per line ("• Climb: …"),
  // wrapped lines that don't start a new ability are joined.
  let tail = '';
  const sp = text.match(SB_SPECIALS_RE);
  if(sp){
    tail = sp[1].split('\n').map(l=>l.trim()).filter(Boolean)
      .reduce((out,l)=>{ if(out.length && !/^(•|[-*]\s|[A-Z][\w'’ -]{1,30}:)/.test(l)) out[out.length-1] += ' '+l; else out.push(l); return out; }, [])
      .join('\n');
    text = text.slice(0, sp.index);
  }
  let name = '';
  const desc = [], stats = [], specials = [];
  let last = null;   // 'stat' | 'special' | 'desc' | null (after an empty line)
  text.split('\n').forEach(rawLine=>{
    const bullet = /^\s*(?:[•●▪■◆♦�]|[-*–]\s)/.test(rawLine);
    let l = rawLine.replace(/^\s*(?:[•●▪■◆♦�]|[-*–](?=\s))\s*/, '').replace(/\s+/g,' ').trim();
    if(!l){ if(last!=='desc') last = null; return; }
    if(!stats.length && !name){
      // "Ape-Man: #E 1d6 | …": name and stats on one line.
      const nm = l.match(/^([^|:]{1,60}?):\s*(\S.*)$/);
      const first = sbLabels(l)[0];
      if(nm && sbIsStatLine(nm[2])){ name = nm[1].trim(); l = nm[2]; }
      // "Nightmare (Undead Type 13) #E 1 | AL LE | …": no colon after the name.
      else if(first && first.at>0 && first.at<=60 && !l.slice(0, first.at).includes('|') && sbLabels(l.slice(first.at)).length>=3){ name = l.slice(0, first.at).trim(); l = l.slice(first.at); }
      else if(!sbIsStatLine(l) && !bullet && l.length<=60){ name = l.replace(/:$/,''); return; }
    }
    if(sbIsStatLine(l)){ sbReadStatLine(l, stats); last = 'stat'; return; }
    const info = l.match(SB_INFO_RE);
    if(info && stats.length){ specials.push(`• ${info[1]}: ${l.slice(info[0].length)}`); last = 'special'; return; }
    if(!stats.length){ desc.push(l); last = 'desc'; return; }
    if(bullet || /^[A-Z][\w'’ -]{0,40}:\s/.test(l)){ specials.push(`• ${l}`); last = 'special'; return; }
    // A wrapped stat line ("10 | AC 8 | HD 1+2", "(Shortbow & Dagger)"); long prose is no stat.
    if(last==='stat' && (l.includes('|') || l.length<=40)){ sbReadStatLine(l, stats); return; }
    if(last==='special'){ specials[specials.length-1] += ' '+l; return; }
    specials.push(l); last = 'special';
  });
  return {name, stats: stats.filter(s=>s.k).map(s=>({k:s.k, v:sbTidy(s.v)})), specials: [...specials, tail].filter(Boolean).join('\n'), desc: desc.join('\n')};
}
// Where a statblock starts in a Kartei text (for the bestiary), or -1. It needs
// hit dice or hit points, plus armour (class), attacks, damage or morale.
function findStatblockStart(notes){
  if(!notes) return -1;
  const lines = notes.split('\n');
  let pos = 0;
  for(let i=0;i<lines.length;i++){
    const l = lines[i].replace(/^\s*(?:[•●▪■◆♦�]|[-*–](?=\s))\s*/, '').trim();
    const nm = l.match(/^([^|:]{1,60}?):\s*(\S.*)$/);
    // It starts at a line with a known label ("AC", "Hit Dice", "Level" …), not at "Rng: … | Dur: …".
    if(sbStartsWithLabel(l) || (nm && sbStartsWithLabel(nm[2])) || sbLabels(l).length>=3){
      // Only the next few lines count: a stray "Damage …" in a description is no statblock.
      const p = parseEnemyStatblock(lines.slice(i, i+8).join('\n'));
      const has = k => p.stats.some(s=>s.k===k && s.v);
      const num = k => p.stats.some(s=>s.k===k && /^[\d½¼⅛⅓¾]/.test(s.v));   // "Hit points doubled" is no stat
      if((num('HD') || num('HP')) && ['AC','ARM','#A','D','ML'].some(has)) return pos;
    }
    pos += lines[i].length + 1;
  }
  return -1;
}
