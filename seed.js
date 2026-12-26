// Escalas que ja' vem dentro do app (DutySeed.kt), para a pagina mostrar o mesmo que o app.
// A planilha manda: se ela tiver a mesma funcao no mesmo dia, vale a da planilha.
(function () {
  const out = [];
  const pad = n => String(n).padStart(2, '0');
  const br = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const put = (d, funcao, nome) => out.push({ data: br(d), funcao, nome, seed: true });

  // Semana de 20/12/2026: domingo, quarta e sabado.
  const sun = new Date(2026, 11, 20), days = [sun, add(sun, 3), add(sun, 6)];
  const three = {
    'Pregadores': ['Gerson', 'Ronaldo', 'Leonardo'],
    'Cantor': ['Ronaldo', 'Elson', 'Jaqueline'],
    'Equipe de Louvor': ['Ronaldo e Sara', 'Elson e Eduardo', 'Genária e Rita'],
    'Sonoplastia': ['Ícaro', 'Delciana', 'Leonardo'],
    'Recepção': ['Jair', 'Elson', 'Marcelo Martins'],
  };
  Object.entries(three).forEach(([r, ns]) => ns.forEach((n, i) => n && put(days[i], r, n)));
  const sat = {
    'Escola Sabatina': 'Ministério Infantil', 'Lição da Escola Sabatina': 'Vanusa', 'Diáconos': 'Roberto e José Antônio',
    'Diaconisas': 'Edileuza e Rita', 'Lanche': 'Genária', 'Adoração Infantil': 'Isaías',
  };
  Object.entries(sat).forEach(([r, n]) => put(days[2], r, n));

  // Sabados de janeiro de 2027 (a partir de 02/01).
  const jan = new Date(2027, 0, 2);
  ['Diáconos', 'Ministério da Criança', 'Escola Sabatina', 'Josenaldo', 'Vanusa'].forEach((n, i) => put(add(jan, 7 * i), 'Escola Sabatina', n));
  ['Isaías', 'Marcelo', 'Leonardo', 'José Antônio', 'José Vanilton'].forEach((n, i) => put(add(jan, 7 * i), 'Lição da Escola Sabatina', n));
  [['02', 'José Vanilton'], ['03', 'Enzo'], ['06', 'Ícaro'], ['09', 'José Vanilton'], ['10', 'Edson Eduardo'], ['13', 'Enzo'], ['16', 'Leonardo']]
    .forEach(([d, n]) => put(new Date(2027, 0, +d), 'Sonoplastia', n));

  window.IASD_SEED = out;
})();
