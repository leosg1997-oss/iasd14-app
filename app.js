'use strict';
// Pagina da IASD Agrovila 14: le a planilha da igreja (abas publicas) e, com senha, grava pelo Apps Script.
// A aba "Membros" (codigos de entrada) nunca e' lida aqui.

const C = window.IASD;
const TZ = 'America/Bahia';
const ROLES = [
  ['Pregadores', 'culto'], ['Diretor de Culto', 'culto'], ['Cantor', 'culto'], ['Equipe de Louvor', 'culto'],
  ['Sonoplastia', 'culto'], ['Recepção', 'culto'],
  ['Escola Sabatina', 'sab'], ['Lição da Escola Sabatina', 'sab'], ['Diáconos', 'sab'], ['Diaconisas', 'sab'],
  ['Lanche', 'sab'], ['Adoração Infantil', 'sab'], ['Pôr do Sol', 'sab'], ['JA', 'sab'],
];
const NOTE = 'Observações';
const DAYS = [['Domingo', 0], ['Quarta', 3], ['Sábado', 6]];
const REQUIRED = { Agenda: ['data', 'titulo', 'hora'], Avisos: ['data', 'titulo', 'mensagem'], Noticias: ['data', 'titulo', 'resumo'], Escalas: ['data', 'funcao', 'nome'] };

const state = { tab: 'semana', week: weekStart(today()), data: null, sub: 'escalas', editWeek: weekStart(today()), monthly: false, month: new Date(today().getFullYear(), today().getMonth(), 1) };
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- datas ----------
function today() { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function weekStart(d) { return addDays(d, -d.getDay()); }
function br(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); }
function dm(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }
function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  return null;
}
const same = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// ---------- por do sol (NOAA, como no app) ----------
function sunset(date) {
  const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI, n360 = v => ((v % 360) + 360) % 360;
  const start = new Date(date.getFullYear(), 0, 0);
  const n = Math.round((date - start) / 864e5);
  const lngH = C.LON / 15, t = n + (18 - lngH) / 24, m = 0.9856 * t - 3.289;
  const l = n360(m + 1.916 * Math.sin(rad(m)) + 0.020 * Math.sin(rad(2 * m)) + 282.634);
  let ra = n360(deg(Math.atan(0.91764 * Math.tan(rad(l)))));
  ra = (ra + Math.floor(l / 90) * 90 - Math.floor(ra / 90) * 90) / 15;
  const sinDec = 0.39782 * Math.sin(rad(l)), cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(C.LAT))) / (cosDec * Math.cos(rad(C.LAT)));
  if (cosH < -1 || cosH > 1) return null;
  const h = deg(Math.acos(cosH)) / 15, ut = (((h + ra - 0.06571 * t - 6.622 - lngH) % 24) + 24) % 24;
  const ms = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) + ut * 36e5;
  return new Date(ms);
}
const hhmm = d => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
function sabbathLine() {
  const now = new Date(), t = today(), dow = t.getDay();
  // Sabado: de sexta ao por do sol ate' sabado ao por do sol.
  const fri = dow === 6 ? addDays(t, -1) : addDays(t, (5 - dow + 7) % 7);
  const fs = sunset(fri), ss = sunset(addDays(fri, 1));
  if (fs && ss && now >= fs && now < ss) return '🕊️ Feliz sábado! Termina às ' + hhmm(ss);
  const next = (dow === 6 || (dow === 5 && fs && now >= fs)) ? addDays(fri, 7) : fri;
  const s = sunset(next);
  return '🌅 Pôr do sol de ' + (same(next, t) ? 'hoje' : 'sexta, ' + dm(next)) + ': ' + (s ? hhmm(s) : '—');
}
// ---------- planilha ----------
function csvParse(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const key = s => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
async function tab(name) {
  const url = 'https://docs.google.com/spreadsheets/d/' + C.SHEET_ID + '/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent(name) + '&t=' + Date.now();
  const r = await fetch(url);
  if (!r.ok) throw new Error('planilha');
  const rows = csvParse(await r.text());
  if (!rows.length) return [];
  const head = rows[0].map(key);
  // Aba que nao existe: o Google devolve a primeira aba; confere as colunas.
  if (!(REQUIRED[name] || []).every(k => head.includes(k))) return [];
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
async function load() {
  const [agenda, avisos, noticias, escalas] = await Promise.all(['Agenda', 'Avisos', 'Noticias', 'Escalas'].map(n => tab(n).catch(() => null)));
  // Como no app: o que ja' vem no app fica por baixo; a planilha manda no mesmo dia e funcao.
  const sheet = escalas || [];
  const taken = new Set(sheet.map(r => { const d = parseDate(r.data); return d ? br(d) + '|' + key(r.funcao).replace(/s$/, '') : ''; }));
  const seed = (window.IASD_SEED || []).filter(r => !taken.has(r.data + '|' + key(r.funcao).replace(/s$/, '')));
  state.data = { agenda: agenda || [], avisos: avisos || [], noticias: noticias || [], escalas: sheet.concat(seed), erro: [agenda, avisos, noticias, escalas].some(x => x === null) };
}

// ---------- telas ----------
function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
  const m = $('#main');
  if (!state.data) { m.innerHTML = '<p class="muted center">Carregando…</p>'; return; }
  const v = { semana: viewWeek, agenda: viewAgenda, avisos: viewNotices, noticias: viewNews, editar: viewEdit }[state.tab];
  m.innerHTML = (state.data.erro ? '<p class="muted center">⚠️ Sem conexão com a planilha. Tente de novo.</p>' : '') + v();
  bind();
}

/** As escalas de uma semana: { role -> [nomes por coluna] } e a observacao. */
function weekData(ws) {
  const days = DAYS.map(([, o]) => addDays(ws, o));
  const rows = {}, extra = [];
  let note = '';
  for (const r of state.data.escalas) {
    const d = parseDate(r.data), i = days.findIndex(x => same(x, d));
    if (i < 0) continue;
    if (key(r.funcao).startsWith('observac')) { note = (note ? note + '\n' : '') + r.nome; continue; }
    const role = ROLES.find(([n]) => key(n) === key(r.funcao) || key(n).replace(/s$/, '') === key(r.funcao).replace(/s$/, ''))?.[0] || r.funcao;
    if (!rows[role]) { rows[role] = [[], [], []]; if (!ROLES.some(([n]) => n === role)) extra.push(role); }
    rows[role][i].push(r.nome);
  }
  return { days, rows, extra, note };
}

// ---------- quadro igual ao do app (DutyBoardScreen) ----------
const ROLE_COLORS = { 'Pregadores': '#BE2020', 'Diretor de Culto': '#7A1F3D', 'Cantor': '#1565C0', 'Equipe de Louvor': '#6A1B9A', 'Sonoplastia': '#00695C',
  'Recepção': '#5F6B00', 'Escola Sabatina': '#256B29', 'Lição da Escola Sabatina': '#283593', 'Diáconos': '#6D4C41', 'Diaconisas': '#AD1457',
  'Lanche': '#855D00', 'Adoração Infantil': '#006A85', 'Pôr do Sol': '#A84300', 'JA': '#455A64' };
const EXTRA_COLORS = ['#4527A0', '#7A1F3D', '#33691E', '#01579B'];
const ROLE_ICONS = { 'Pregadores': 'record_voice_over', 'Diretor de Culto': 'campaign', 'Cantor': 'mic', 'Equipe de Louvor': 'library_music',
  'Sonoplastia': 'headphones', 'Recepção': 'handshake', 'Escola Sabatina': 'auto_stories', 'Lição da Escola Sabatina': 'menu_book',
  'Diáconos': 'volunteer_activism', 'Diaconisas': 'local_florist', 'Lanche': 'restaurant', 'Adoração Infantil': 'child_care', 'Pôr do Sol': 'wb_twilight', 'JA': 'local_fire_department' };
const VERSE = '“Está escrito: Nem só de pão viverá o homem, mas de toda palavra que procede da boca de Deus.” (Mateus 4:4)';
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const rkey = s => key(s).replace(/s$/, '');
const roleName = r => (ROLES.find(([n]) => rkey(n) === rkey(r)) || [r])[0];
const isNote = r => key(r).startsWith('observac') || key(r) === 'recado';
function roleColor(r) {
  const n = roleName(r);
  if (ROLE_COLORS[n]) return ROLE_COLORS[n];
  let h = 0; for (const c of rkey(r)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return EXTRA_COLORS[((h % 4) + 4) % 4];
}
const people = s => String(s).split(/\s+e\s+|[,/&;+\n]/).map(x => x.trim()).filter(Boolean);
const joinNames = ns => ns.length < 2 ? ns.join('') : ns.slice(0, -1).join(', ') + ' e ' + ns[ns.length - 1];
const join = list => joinNames([...new Set(list.flatMap(d => people(d.nome)))]);
function weekTitle(s) {
  const e = addDays(s, 6);
  return s.getMonth() === e.getMonth() ? `${s.getDate()} a ${e.getDate()} de ${MONTHS_FULL[e.getMonth()]} de ${e.getFullYear()}`
    : `${s.getDate()} de ${MONTHS_FULL[s.getMonth()]} a ${e.getDate()} de ${MONTHS_FULL[e.getMonth()]} de ${e.getFullYear()}`;
}
const dayTitle = d => WEEKDAYS[d.getDay()] + ', ' + dm(d);
const duties = () => state.data.escalas.map(r => ({ ...r, d: parseDate(r.data) })).filter(r => r.d && r.funcao && r.nome);

/** DutyBoard.build + template: funcoes dos 3 dias, as do sabado, outros dias e as observacoes. */
function buildBoard(ws) {
  const cols = DAYS.map(([, o]) => addDays(ws, o)), end = addDays(ws, 6);
  const week = duties().filter(r => r.d >= ws && r.d <= end);
  const groups = {};
  week.filter(r => !isNote(r.funcao)).forEach(r => (groups[rkey(r.funcao)] = groups[rkey(r.funcao)] || []).push(r));
  const known = new Set(ROLES.map(([n]) => rkey(n)));
  const list = ROLES.map(([n, s]) => [n, s]).concat(Object.keys(groups).filter(k => !known.has(k)).map(k => [groups[k][0].funcao, 'sab']));
  const shared = [], saturday = [], others = [];
  list.forEach(([n, span]) => {
    const g = groups[rkey(n)]; if (!g) return;
    const inCols = g.filter(r => cols.some(c => same(c, r.d))), off = g.filter(r => !cols.some(c => same(c, r.d)));
    if (inCols.length) {
      if (span === 'culto' || inCols.some(r => !same(r.d, cols[2]))) shared.push([n, cols.map(c => join(inCols.filter(r => same(r.d, c))))]);
      else saturday.push([n, [join(inCols)]]);
    }
    if (off.length) {
      const byDay = {}; off.forEach(r => (byDay[br(r.d)] = byDay[br(r.d)] || { d: r.d, l: [] }).l.push(r));
      others.push([n, [Object.values(byDay).sort((a, b) => a.d - b.d).map(x => `${join(x.l)} (${WEEKDAYS[x.d.getDay()].slice(0, 3).toLowerCase()} ${dm(x.d)})`).join(' · ')]]);
    }
  });
  const note = week.filter(r => isNote(r.funcao)).map(r => r.nome).join('\n');
  // Modelo: todas as funcoes, na ordem da igreja; as vazias em branco.
  const order = n => { const i = ROLES.findIndex(([x]) => rkey(x) === rkey(n)); return i < 0 ? ROLES.length : i; };
  const present = new Set(shared.concat(saturday).map(([n]) => rkey(n)));
  const fill = (rows, span, cells) => rows.concat(ROLES.filter(([n, s]) => s === span && !present.has(rkey(n))).map(([n]) => [n, Array(cells).fill('')])).sort((a, b) => order(a[0]) - order(b[0]));
  return { cols, shared: fill(shared, 'culto', 3), saturday: fill(saturday, 'sab', 1), others, note, empty: !week.length };
}

function boardRows(rows) {
  return rows.map(([n, cells]) => {
    const c = roleColor(n), icon = ROLE_ICONS[roleName(n)] || 'event';
    return `<div class="brow" style="--c:${c}"><span class="mi">${icon}</span><span class="brole">${esc(n)}</span>` +
      cells.map(x => `<span class="bcell${x ? '' : ' blank'}">${x ? esc(x) : '—'}</span>`).join('') + '</div>';
  }).join('');
}

function viewWeek() {
  const monthly = state.monthly;
  let h = `<div class="pills"><button class="pill${monthly ? '' : ' on'}" data-mode="w">Semana</button><button class="pill${monthly ? ' on' : ''}" data-mode="m">Mês</button></div>`;
  if (monthly) {
    const m = state.month;
    h += `<div class="bnav"><button class="chev" data-month="-1">chevron_left</button><b>${MONTHS_FULL[m.getMonth()][0].toUpperCase() + MONTHS_FULL[m.getMonth()].slice(1)} de ${m.getFullYear()}</b><button class="chev" data-month="1">chevron_right</button></div>`;
    const all = duties().filter(r => r.d.getMonth() === m.getMonth() && r.d.getFullYear() === m.getFullYear());
    const byDay = {}; all.forEach(r => (byDay[br(r.d)] = byDay[br(r.d)] || { d: r.d, l: [] }).l.push(r));
    const days = Object.values(byDay).sort((a, b) => a.d - b.d);
    if (!days.length) return h + '<p class="muted">Nenhuma escala neste mês.</p>';
    return h + days.map(({ d, l }) => {
      const g = {}; l.filter(r => !isNote(r.funcao)).forEach(r => (g[rkey(r.funcao)] = g[rkey(r.funcao)] || []).push(r));
      const order = n => { const i = ROLES.findIndex(([x]) => rkey(x) === n); return i < 0 ? 99 : i; };
      const rows = Object.keys(g).sort((a, b) => order(a) - order(b)).map(k => [roleName(g[k][0].funcao), [join(g[k])]]);
      const note = l.filter(r => isNote(r.funcao)).map(r => r.nome).join('\n');
      return `<div class="glass daycard" data-goweek="${br(weekStart(d))}"><div class="dtitle">${dayTitle(d)}</div>${boardRows(rows)}${note ? `<div class="dnote">${esc(note)}</div>` : ''}</div>`;
    }).join('');
  }
  h += `<div class="pills"><button class="chip" id="prayerBtn">🙏 Semana de Oração</button></div>`;
  if (state.prayerAsk) h += prayerPicker();
  const pr = prayer();
  if (pr && !state.prayerAsk && pr.some(d => same(weekStart(d), state.week))) h += prayerView(pr);
  const ws = state.week, b = buildBoard(ws);
  h += `<div class="bnav"><button class="chev" data-week="-7">chevron_left</button><b>${weekTitle(ws)}</b><button class="chev" data-week="7">chevron_right</button></div>`;
  if (b.empty) h += '<p class="muted">Esta semana ainda está em branco.</p>';
  h += '<div class="glass board2">';
  h += '<div class="bhead"><span></span>' + b.cols.map((d, i) => `<span>${DAYS[i][0]}<br>${dm(d)}</span>`).join('') + '</div>' + boardRows(b.shared);
  h += `<div class="band side">Sábado ${dm(b.cols[2])}</div>` + boardRows(b.saturday);
  h += `<div class="obs"><small>OBSERVAÇÕES</small><p>${b.note ? esc(b.note) : '—'}</p></div>`;
  if (b.others.length) h += '<div class="band side">Outros dias</div>' + boardRows(b.others);
  h += `<p class="verse">${VERSE}</p></div>`;
  return h;
}
function dateBox(d) { return `<span class="date">${d ? String(d.getDate()).padStart(2, '0') + '<br>' + MONTHS[d.getMonth()] : '?'}</span>`; }

function viewAgenda() {
  const t = today();
  const list = state.data.agenda.map(r => ({ ...r, d: parseDate(r.data), e: parseDate(r.ate || r.fim || '') }))
    .filter(r => r.d && (r.e || r.d) >= t).sort((a, b) => a.d - b.d);
  if (!list.length) return '<div class="card center muted">Nenhum evento à frente.</div>';
  return list.map(r => `<div class="card row">${dateBox(r.d)}<div class="grow"><h3>${esc(r.titulo)}</h3>
    <div class="muted">${[r.hora, r.local, r.responsavel, r.e ? 'até ' + dm(r.e) : ''].filter(Boolean).map(esc).join(' · ')}</div>
    ${r.descricao ? `<p class="pre">${esc(r.descricao)}</p>` : ''}</div></div>`).join('');
}

function viewNotices() {
  const t = today(), from = addDays(t, -30);
  const list = state.data.avisos.map(r => ({ ...r, d: parseDate(r.data) })).filter(r => r.d && r.d >= from).sort((a, b) => b.d - a.d);
  if (!list.length) return '<div class="card center muted">Nenhum aviso recente.</div>';
  return list.map(r => `<div class="card row">${dateBox(r.d)}<div class="grow"><h3>${esc(r.titulo)}</h3><p class="pre">${esc(r.mensagem)}</p></div></div>`).join('');
}

function viewNews() {
  const list = state.data.noticias.map(r => ({ ...r, d: parseDate(r.data) })).filter(r => r.d).sort((a, b) => b.d - a.d).slice(0, 30);
  if (!list.length) return '<div class="card center muted">Nenhuma notícia.</div>';
  return list.map(r => `<div class="card row">${dateBox(r.d)}<div class="grow"><h3>${esc(r.titulo)}</h3><div class="muted">${esc(r.categoria)}</div><p class="pre">${esc(r.resumo)}</p></div></div>`).join('');
}

// ---------- Semana de Oracao (7, 8 ou 10 dias; todo dia tem as funcoes do culto, so' o sabado tem a lista inteira) ----------
const PRAYER_LENGTHS = [7, 8, 10];
function prayer() {
  const s = parseDate(localStorage.getItem('iasd-oracao-inicio') || ''), n = +localStorage.getItem('iasd-oracao-dias') || 0;
  return s && n ? Array.from({ length: n }, (_, i) => addDays(s, i)) : null;
}
function nextSaturday() { const t = today(); return addDays(t, (6 - t.getDay() + 7) % 7); }
function prayerPicker() {
  const p = prayer(), s = p ? p[0] : nextSaturday(), n = p ? p.length : 8;
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return `<div class="card"><h3>🙏 Semana de Oração</h3><label>Primeiro dia</label><input type="date" id="prStart" value="${iso(s)}">
    <label>Quantos dias</label><div class="pills" style="justify-content:flex-start">${PRAYER_LENGTHS.map(x => `<button class="pill${x === n ? ' on' : ''}" data-prlen="${x}">${x} dias</button>`).join('')}</div>
    <p></p><button class="btn main" id="prOk">Mostrar</button>${p ? '<p class="center"><button class="btn danger" id="prDel">Tirar a Semana de Oração</button></p>' : ''}</div>`;
}
function dayCards(days) {
  const all = duties();
  return days.map(d => {
    const l = all.filter(r => same(r.d, d));
    if (!l.length) return '';
    const g = {}; l.filter(r => !isNote(r.funcao)).forEach(r => (g[rkey(r.funcao)] = g[rkey(r.funcao)] || []).push(r));
    const order = n => { const i = ROLES.findIndex(([x]) => rkey(x) === n); return i < 0 ? 99 : i; };
    const rows = Object.keys(g).sort((a, b) => order(a) - order(b)).map(k => [roleName(g[k][0].funcao), [join(g[k])]]);
    const note = l.filter(r => isNote(r.funcao)).map(r => r.nome).join('\n');
    return `<div class="glass daycard" data-goweek="${br(weekStart(d))}"><div class="dtitle">${dayTitle(d)}</div>${boardRows(rows)}${note ? `<div class="dnote">${esc(note)}</div>` : ''}</div>`;
  }).join('');
}
function prayerView(p) {
  const withList = p.filter(d => duties().some(r => same(r.d, d))).length;
  return `<div class="card prayer"><b>🙏 Semana de Oração</b><div class="muted">${dm(p[0])} a ${dm(p[p.length - 1])} · ${p.length} dias · ${withList} com lista</div></div>` +
    (withList ? dayCards(p) : '<p class="muted center">Ainda sem lista para estes dias.</p>');
}

/** Editor da Semana de Oracao: cada dia com as funcoes do culto; o sabado com todas. */
function editPrayer() {
  const p = prayer();
  if (!p) return '<div class="card center">Escolha o período em <b>Escalas → 🙏 Semana de Oração</b> e volte aqui.</div>';
  const all = duties();
  let h = `<div class="card prayer"><b>🙏 Semana de Oração</b><div class="muted">${dm(p[0])} a ${dm(p[p.length - 1])} · ${p.length} dias</div></div>`;
  p.forEach((d, i) => {
    const l = all.filter(r => same(r.d, d) && !isNote(r.funcao));
    const roles = ROLES.filter(([, s]) => d.getDay() === 6 || s === 'culto').map(([n]) => n);
    l.forEach(r => { const n = roleName(r.funcao); if (!roles.includes(n)) roles.push(n); });
    h += `<div class="glass daycard"><div class="dtitle">${dayTitle(d)}</div>` + roles.map(n => {
      const v = join(l.filter(r => rkey(r.funcao) === rkey(n))).replace(/ e (?=[^,]*$)/, ', ');
      return `<div class="erow"><span class="brole" style="color:${roleColor(n)}">${esc(n)}</span><input data-pday="${i}" data-prole="${esc(n)}" value="${esc(v)}"></div>`;
    }).join('') + '</div>';
  });
  const note = all.filter(r => same(r.d, p[p.length - 1]) && isNote(r.funcao)).map(r => r.nome).join('\n');
  h += `<label>Observações (último dia)</label><textarea id="prNote">${esc(note)}</textarea>`;
  return h + '<p class="muted">Mais de uma pessoa: separe por vírgula.</p><button class="btn main" id="savePrayer">Salvar Semana de Oração</button>';
}

async function savePrayer() {
  const p = prayer(), linhas = [];
  document.querySelectorAll('input[data-pday]').forEach(inp => inp.value.split(',').map(s => s.trim()).filter(Boolean)
    .forEach(n => linhas.push({ data: br(p[+inp.dataset.pday]), funcao: inp.dataset.prole, nome: n })));
  const note = $('#prNote').value.trim();
  if (note) linhas.push({ data: br(p[p.length - 1]), funcao: NOTE, nome: note });
  const j = await call({ acao: 'semana', inicio: br(p[0]), fim: br(p[p.length - 1]), linhas });
  toast('Semana de Oração salva ✔ (' + j.gravadas + ' linhas)');
}

// ---------- editar (com senha) ----------
const pass = () => sessionStorage.getItem('iasd-senha');
async function call(body) {
  const r = await fetch(C.SCRIPT_URL, { method: 'POST', body: JSON.stringify({ ...body, senha: pass() }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.erro || 'Erro');
  return j;
}
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3000); }

function viewEdit() {
  if (!C.SCRIPT_URL) return '<div class="card center">✏️ A edição ainda não foi ligada.<p class="muted">Falta colar o programa na planilha (Apps Script) e pôr o endereço em config.js.</p></div>';
  if (!pass()) return `<div class="card"><h3>✏️ Editar</h3><label>Senha</label><input type="password" id="pw" autocomplete="current-password"><p></p><button class="btn main" id="login">Entrar</button></div>`;
  const subs = [['escalas', 'Escalas'], ['oracao', '🙏 Oração'], ['avisos', 'Avisos'], ['agenda', 'Agenda'], ['noticias', 'Notícias']];
  let h = '<div class="subtabs">' + subs.map(([k, l]) => `<button data-sub="${k}" class="${state.sub === k ? 'on' : ''}">${l}</button>`).join('') + '</div>';
  h += { escalas: editWeek, oracao: editPrayer, avisos: () => editList('Avisos', [['Data', 'date'], ['Título', 'text'], ['Mensagem', 'area']], state.data.avisos, r => [r.data, r.titulo, r.mensagem]),
    agenda: () => editList('Agenda', [['Data', 'date'], ['Hora', 'text'], ['Título', 'text'], ['Local', 'text'], ['Responsável', 'text'], ['Categoria', 'text'], ['Descrição', 'area']], state.data.agenda, r => [r.data, r.titulo, [r.hora, r.local].filter(Boolean).join(' · ')]),
    noticias: () => editList('Noticias', [['Data', 'date'], ['Título', 'text'], ['Categoria', 'text'], ['Resumo', 'area']], state.data.noticias, r => [r.data, r.titulo, r.resumo]) }[state.sub]();
  return h + '<p class="center"><button class="btn danger" id="logout">Sair da edição</button></p>';
}

function editWeek() {
  const ws = state.editWeek, w = weekData(ws);
  let h = `<div class="weeknav"><button class="btn round" data-eweek="-7">‹</button><b>Semana ${dm(ws)} a ${dm(addDays(ws, 6))}</b><button class="btn round" data-eweek="7">›</button></div>`;
  h += '<table class="board edit-board"><tr><th class="role"></th>' + w.days.map((d, i) => `<th>${DAYS[i][0]}<br>${dm(d)}</th>`).join('') + '</tr>';
  const all = ROLES.concat(w.extra.map(e => [e, 'sab']));
  all.forEach(([r, span]) => {
    h += `<tr><td class="role">${esc(r)}</td>` + [0, 1, 2].map(i => (span === 'sab' && i < 2) ? '<td class="empty">·</td>'
      : `<td><input data-role="${esc(r)}" data-col="${i}" value="${esc((w.rows[r] || [[], [], []])[i].join(', '))}"></td>`).join('') + '</tr>';
  });
  h += '</table><label>Outra função (sábado)</label><div class="grid2"><input id="xrole" placeholder="Função"><input id="xname" placeholder="Nome"></div>';
  h += `<label>Observações (sábado)</label><textarea id="wnote">${esc(w.note)}</textarea>`;
  h += '<p class="muted">Mais de uma pessoa: separe por vírgula. O app recebe a escala quando atualizar.</p><button class="btn main" id="saveweek">Salvar semana</button>';
  return h;
}

function editList(tabName, fields, rows, show) {
  let h = '<div class="card"><h3>Novo</h3>';
  fields.forEach(([f, t]) => {
    const id = 'f-' + key(f);
    h += `<label>${f}</label>` + (t === 'area' ? `<textarea id="${id}"></textarea>` : `<input id="${id}" ${t === 'date' ? `type="date" value="${new Date(today() - today().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}"` : ''}>`);
  });
  h += `<p></p><button class="btn main" data-add="${tabName}">Salvar</button></div>`;
  const list = rows.map(r => ({ r, d: parseDate(r.data) })).filter(x => x.d).sort((a, b) => b.d - a.d).slice(0, 40);
  h += list.map(({ r, d }) => { const [dt, ti, sub] = show(r); return `<div class="card row">${dateBox(d)}<div class="grow"><h3>${esc(ti)}</h3><div class="muted">${esc(sub || '')}</div></div>
    <button class="btn danger" data-del="${tabName}" data-date="${esc(dt)}" data-title="${esc(ti)}">Apagar</button></div>`; }).join('');
  return h;
}

async function saveWeek() {
  const ws = state.editWeek, days = DAYS.map(([, o]) => addDays(ws, o));
  const linhas = [];
  document.querySelectorAll('input[data-role]').forEach(inp => {
    inp.value.split(',').map(s => s.trim()).filter(Boolean).forEach(n => linhas.push({ data: br(days[+inp.dataset.col]), funcao: inp.dataset.role, nome: n }));
  });
  const xr = $('#xrole').value.trim(), xn = $('#xname').value.trim();
  if (xr && xn) xn.split(',').map(s => s.trim()).filter(Boolean).forEach(n => linhas.push({ data: br(days[2]), funcao: xr, nome: n }));
  const note = $('#wnote').value.trim();
  if (note) linhas.push({ data: br(days[2]), funcao: NOTE, nome: note });
  const j = await call({ acao: 'semana', inicio: br(ws), fim: br(addDays(ws, 6)), linhas });
  toast('Semana salva ✔ (' + j.gravadas + ' linhas)');
}

function bind() {
  document.querySelectorAll('[data-week]').forEach(b => b.onclick = () => { state.week = addDays(state.week, +b.dataset.week); render(); });
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { state.monthly = b.dataset.mode === 'm'; if (state.monthly) { const s = addDays(state.week, 6); state.month = new Date(s.getFullYear(), s.getMonth(), 1); } render(); });
  document.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + +b.dataset.month, 1); render(); });
  document.querySelectorAll('[data-goweek]').forEach(c => c.onclick = () => { state.week = parseDate(c.dataset.goweek); state.monthly = false; render(); });
  document.querySelectorAll('[data-eweek]').forEach(b => b.onclick = () => { state.editWeek = addDays(state.editWeek, +b.dataset.eweek); render(); });
  document.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { state.sub = b.dataset.sub; render(); });
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); await load(); render(); } catch (e) { toast('⚠️ ' + e.message); btn.disabled = false; } };
  const login = $('#login');
  if (login) {
    const go = () => busy(login, async () => {
      sessionStorage.setItem('iasd-senha', $('#pw').value);
      try { await call({ acao: 'entrar' }); } catch (e) { sessionStorage.removeItem('iasd-senha'); throw e; }
    });
    login.onclick = go; $('#pw').onkeydown = e => { if (e.key === 'Enter') go(); };
  }
  const out = $('#logout'); if (out) out.onclick = () => { sessionStorage.removeItem('iasd-senha'); render(); };
  const sw = $('#saveweek'); if (sw) sw.onclick = () => busy(sw, saveWeek);
  const sp = $('#savePrayer'); if (sp) sp.onclick = () => busy(sp, savePrayer);
  const pb = $('#prayerBtn'); if (pb) pb.onclick = () => { state.prayerAsk = !state.prayerAsk; state.prLen = (prayer() || []).length || 8; render(); };
  document.querySelectorAll('[data-prlen]').forEach(b => b.onclick = () => { state.prLen = +b.dataset.prlen; document.querySelectorAll('[data-prlen]').forEach(x => x.classList.toggle('on', x === b)); });
  const po = $('#prOk'); if (po) po.onclick = () => {
    const v = $('#prStart').value; if (!v) return;
    const [y, m, d] = v.split('-'); const s = new Date(+y, +m - 1, +d);
    localStorage.setItem('iasd-oracao-inicio', br(s)); localStorage.setItem('iasd-oracao-dias', String(state.prLen || 8));
    state.prayerAsk = false; state.week = weekStart(s); render();
  };
  const pd = $('#prDel'); if (pd) pd.onclick = () => { localStorage.removeItem('iasd-oracao-inicio'); localStorage.removeItem('iasd-oracao-dias'); state.prayerAsk = false; render(); };
  document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => busy(b, async () => {
    const linha = {};
    document.querySelectorAll('[id^="f-"]').forEach(el => {
      const label = el.previousElementSibling.textContent;
      let v = el.value.trim();
      if (el.type === 'date' && v) { const [y, m, d] = v.split('-'); v = d + '/' + m + '/' + y; }
      linha[label] = v;
    });
    if (!linha['Título']) throw new Error('Escreva o título.');
    await call({ acao: 'adicionar', aba: b.dataset.add, linha });
    toast('Salvo ✔');
  }));
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (!confirm('Apagar “' + b.dataset.title + '”?')) return;
    busy(b, async () => { await call({ acao: 'apagar', aba: b.dataset.del, linha: { Data: b.dataset.date, 'Título': b.dataset.title } }); toast('Apagado ✔'); });
  });
}

document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; render(); });
$('#sabbath').textContent = sabbathLine();
load().then(render);
