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

const state = { tab: 'semana', week: weekStart(today()), data: null, sub: 'escalas', editWeek: weekStart(today()) };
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

function viewWeek() {
  const ws = state.week, w = weekData(ws);
  const order = ROLES.map(r => r[0]).concat(w.extra).filter(r => w.rows[r]);
  let h = `<div class="weeknav"><button class="btn round" data-week="-7">‹</button><b>Semana ${dm(ws)} a ${dm(addDays(ws, 6))}</b><button class="btn round" data-week="7">›</button></div>`;
  if (!order.length && !w.note) return h + '<div class="card center muted">Nenhuma escala publicada para esta semana.</div>';
  h += '<table class="board"><tr><th class="role"></th>' + w.days.map((d, i) => `<th>${DAYS[i][0]}<br>${dm(d)}</th>`).join('') + '</tr>';
  for (const r of order) h += `<tr><td class="role">${esc(r)}</td>` + w.rows[r].map(n => n.length ? `<td>${n.map(esc).join('<br>')}</td>` : '<td class="empty">—</td>').join('') + '</tr>';
  h += '</table>';
  if (w.note) h += `<div class="note"><b>OBSERVAÇÕES</b><p>${esc(w.note)}</p></div>`;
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
  const subs = [['escalas', 'Escalas'], ['avisos', 'Avisos'], ['agenda', 'Agenda'], ['noticias', 'Notícias']];
  let h = '<div class="subtabs">' + subs.map(([k, l]) => `<button data-sub="${k}" class="${state.sub === k ? 'on' : ''}">${l}</button>`).join('') + '</div>';
  h += { escalas: editWeek, avisos: () => editList('Avisos', [['Data', 'date'], ['Título', 'text'], ['Mensagem', 'area']], state.data.avisos, r => [r.data, r.titulo, r.mensagem]),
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
