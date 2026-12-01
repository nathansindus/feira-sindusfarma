/* ═══ PALESTRANTES — aba do dashboard "Inteligência do Censo" ═══
   Lê palestrantes.json (agente n8n) e decisoes.json (aprovações) do GitHub
   e envia cada decisão para o webhook do n8n, que grava no GitHub.        */
(function () {
  var CFG = {
    // ↓ preencha com o repositório onde ficam palestrantes.json e decisoes.json
    githubRaw: 'https://raw.githubusercontent.com/nathansindus/feira-sindusfarma/main/',
    // ↓ URL de produção do webhook do n8n (fluxo "Decisões de palestrantes")
    webhook: 'https://gibs-sindusfarma.app.n8n.cloud/webhook/2d205f8f-1267-4e61-b216-4b96f7bb0766',
    chave: 'nexus-palestrantes'   // enviada no header X-Nexus-Key (confira no n8n)
  };
  var PILARES = [
    { id: 'todos', label: 'Todos os pilares', cor: '#00e5c0' },
    { id: 'Liderança', cor: '#4da6ff' }, { id: 'RH', cor: '#a78bfa' }, { id: 'Pesquisa Clínica', cor: '#34d399' },
    { id: 'Financeiro', cor: '#fbbf24' }, { id: 'Força de Vendas', cor: '#f472b6' }, { id: 'Fábrica', cor: '#22d3ee' }
  ];
  var st = { pilar: 'todos', status: 'todos', aberto: false, dados: { sessoes: [] }, dec: {}, carregado: false, erro: '' };
  var LS = 'nexus_pal_';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(LS + k); localStorage.setItem(LS + k, v); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function url(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? esc(u) : ''; }
  function cor(p) { for (var i = 0; i < PILARES.length; i++) if (PILARES[i].id === p) return PILARES[i].cor; return '#00e5c0'; }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function cid(s, c) { return c.id || (s.id + '__' + slug(c.nome)); }

  /* ---------- dados ---------- */
  function getJSON(nome) {
    return fetch(nome + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () {
        if (/COLE_AQUI/.test(CFG.githubRaw)) throw new Error('cfg');
        return fetch(CFG.githubRaw + nome + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); });
      });
  }
  function carregar() {
    st.erro = '';
    Promise.all([
      getJSON('palestrantes.json').catch(function (e) { if (e && e.message === 'cfg') st.erro = 'Configure o repositório do GitHub em palestrantes-dash.js.'; return { sessoes: [] }; }),
      getJSON('decisoes.json').catch(function () { return { decisoes: {} }; })
    ]).then(function (r) {
      st.dados = r[0] || { sessoes: [] };
      st.dec = (r[1] && r[1].decisoes) || {};
      try { var loc = JSON.parse(ls('pend') || '{}'); for (var k in loc) if (!st.dec[k] || st.dec[k].data < loc[k].data) st.dec[k] = loc[k]; } catch (e) {}
      st.carregado = true; render();
    });
  }
  function decidir(sessao, cand, status) {
    var nomeInp = document.getElementById('palNome'), quem = (nomeInp && nomeInp.value || '').trim();
    if (!quem) { aviso('Preencha seu nome antes de aprovar ou rejeitar.', true); nomeInp && nomeInp.focus(); return; }
    ls('nome', quem);
    var id = cid(sessao, cand);
    var reg = { candidato_id: id, sessao_id: sessao.id, sessao_titulo: sessao.titulo, pilar: sessao.pilar,
      candidato: cand.nome, empresa: cand.empresa || '', status: status, responsavel: quem, data: new Date().toISOString() };
    var antes = st.dec[id];
    st.dec[id] = reg; render();
    var pend = {}; try { pend = JSON.parse(ls('pend') || '{}'); } catch (e) {}
    pend[id] = reg; ls('pend', JSON.stringify(pend));
    if (/COLE_AQUI/.test(CFG.webhook)) { aviso('Decisão registrada só neste navegador: configure o webhook do n8n em palestrantes-dash.js.', true); return; }
    fetch(CFG.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nexus-Key': CFG.chave }, body: JSON.stringify(reg) })
      .then(function (r) { if (!r.ok) throw 0; aviso((status === 'aprovado' ? 'Aprovado: ' : 'Rejeitado: ') + cand.nome + ' · salvo no GitHub'); })
      .catch(function () {
        if (antes) st.dec[id] = antes; else delete st.dec[id];
        delete pend[id]; ls('pend', JSON.stringify(pend)); render();
        aviso('Não foi possível salvar a decisão. Tente de novo.', true);
      });
  }
  function desfazer(sessao, cand) { decidir(sessao, cand, 'pendente'); }

  /* ---------- UI ---------- */
  var painel, botao;
  function aviso(msg, erro) {
    var t = document.getElementById('palToast'); if (!t) return;
    t.textContent = msg; t.style.background = erro ? '#3a1d1d' : '#0f2f2a'; t.style.borderColor = erro ? '#f87171' : '#00e5c0';
    t.style.opacity = '1'; clearTimeout(t._h); t._h = setTimeout(function () { t.style.opacity = '0'; }, 3500);
  }
  function chip(txt, c) { return '<span style="font-size:10.5px;font-weight:700;padding:3px 9px;border-radius:99px;color:' + c + ';border:1px solid ' + c + '55;background:' + c + '1a;white-space:nowrap;">' + txt + '</span>'; }
  function btn(label, act, c, on) {
    return '<button data-act="' + act + '" style="padding:7px 12px;border-radius:8px;font:700 12px Manrope,sans-serif;cursor:pointer;border:1px solid ' + c + ';background:' + (on ? c : 'transparent') + ';color:' + (on ? '#062018' : c) + ';">' + label + '</button>';
  }
  function kpi(n, l, c) { return '<div style="flex:1;min-width:150px;background:var(--card,#0f1f3d);border:1px solid var(--border,#1e3555);border-top:3px solid ' + c + ';border-radius:14px;padding:16px 18px;"><div style="font:700 10.5px Manrope,sans-serif;letter-spacing:.12em;color:var(--muted,#8aa4c6);text-transform:uppercase;">' + l + '</div><div style="font:700 30px \'Space Grotesk\',sans-serif;color:' + c + ';margin-top:8px;">' + n + '</div></div>'; }

  function render() {
    if (!painel) return;
    var ss = st.dados.sessoes || [], nCand = 0, nApr = 0, nRej = 0, nSessApr = 0;
    ss.forEach(function (s) { var tem = false; (s.candidatos || []).forEach(function (c) { nCand++; var d = st.dec[cid(s, c)]; if (d && d.status === 'aprovado') { nApr++; tem = true; } if (d && d.status === 'rejeitado') nRej++; }); if (tem) nSessApr++; });
    var nome = ls('nome') || '';
    var h = '<div style="padding:22px 26px 40px;">';
    h += '<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:20px;">' + kpi(ss.length, 'Sessões analisadas', '#4da6ff') + kpi(nCand, 'Sugestões do agente', '#a78bfa') + kpi(nApr, 'Aprovados', '#00e5c0') + kpi(nRej, 'Rejeitados', '#f87171') + kpi(nSessApr + ' / ' + ss.length, 'Sessões com palestrante', '#fbbf24') + '</div>';
    h += '<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">'
      + '<label style="font:700 11px Manrope,sans-serif;letter-spacing:.12em;color:var(--muted,#8aa4c6);text-transform:uppercase;">Seu nome</label>'
      + '<input id="palNome" value="' + esc(nome) + '" placeholder="Quem está avaliando" style="flex:0 1 260px;padding:10px 14px;border-radius:10px;border:1px solid var(--border2,#274168);background:var(--surface,#0b1730);color:var(--text,#e9f1fb);font:600 13px Manrope,sans-serif;outline:none;">'
      + '<div style="margin-left:auto;display:flex;gap:6px;">';
    [['todos', 'Todas'], ['pendente', 'Pendentes'], ['aprovado', 'Aprovadas'], ['rejeitado', 'Rejeitadas']].forEach(function (o) {
      var on = st.status === o[0]; h += '<button data-st="' + o[0] + '" style="padding:8px 12px;border-radius:8px;font:700 12px Manrope,sans-serif;cursor:pointer;border:1px solid ' + (on ? '#00e5c0' : 'var(--border2,#274168)') + ';background:' + (on ? 'rgba(0,229,192,.12)' : 'transparent') + ';color:' + (on ? '#00e5c0' : 'var(--muted,#8aa4c6)') + ';">' + o[1] + '</button>';
    });
    h += '</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px;">';
    PILARES.forEach(function (p) { var on = st.pilar === p.id; h += '<button data-pil="' + esc(p.id) + '" style="padding:9px 16px;border-radius:9px;font:700 12.5px Manrope,sans-serif;cursor:pointer;border:1px solid ' + (on ? p.cor : 'var(--border2,#274168)') + ';background:' + (on ? p.cor : 'transparent') + ';color:' + (on ? '#062018' : 'var(--muted,#8aa4c6)') + ';">' + esc(p.label || p.id) + '</button>'; });
    h += '</div>';

    if (!st.carregado) h += '<div style="padding:40px;text-align:center;color:var(--dim,#5f7a9c);">Carregando sugestões…</div>';
    else if (!ss.length) h += '<div style="padding:44px;text-align:center;color:var(--dim,#5f7a9c);border:1px dashed var(--border2,#274168);border-radius:14px;line-height:1.7;">' + (st.erro ? esc(st.erro) + '<br>' : '') + 'Ainda não há sugestões. Assim que o agente rodar no n8n, as 3 indicações de cada sessão aparecem aqui.</div>';
    else {
      var lista = ss.filter(function (s) { return st.pilar === 'todos' || s.pilar === st.pilar; });
      var algum = false;
      lista.forEach(function (s, si) {
        var cs = (s.candidatos || []).map(function (c) { var d = st.dec[cid(s, c)]; return { c: c, d: d, status: d && d.status !== 'pendente' ? d.status : 'pendente' }; });
        cs.sort(function (a, b) { var o = { aprovado: 0, pendente: 1, rejeitado: 2 }; return o[a.status] - o[b.status]; });
        var vis = cs.filter(function (x) { return st.status === 'todos' || x.status === st.status; });
        if (st.status !== 'todos' && !vis.length) return;
        algum = true;
        var aprovados = cs.filter(function (x) { return x.status === 'aprovado'; }), pc = cor(s.pilar);
        h += '<div style="background:var(--card,#0f1f3d);border:1px solid ' + (aprovados.length ? '#00e5c055' : 'var(--border,#1e3555)') + ';border-radius:16px;margin-bottom:16px;overflow:hidden;">'
          + '<div style="padding:14px 18px;border-bottom:1px solid var(--border,#1e3555);display:flex;gap:12px;align-items:center;flex-wrap:wrap;">'
          + '<span style="font:700 12.5px \'Space Grotesk\',sans-serif;padding:6px 10px;border-radius:8px;background:rgba(77,166,255,.1);color:#4da6ff;white-space:nowrap;">Dia ' + esc(s.dia) + ' · ' + esc(s.ini) + '–' + esc(s.fim) + '</span>'
          + '<div style="flex:1;min-width:220px;font:700 14.5px Manrope,sans-serif;line-height:1.4;">' + esc(s.titulo) + '</div>'
          + chip(esc(s.pilar), pc) + chip((s.formato === 'mesa' ? 'Mesa redonda' : s.formato === 'magna' ? 'Palestra magna' : 'Palestra') + ' · ' + esc(s.vagas || 1) + ' vaga(s)', '#8aa4c6')
          + (aprovados.length ? chip('✓ ' + esc(aprovados.map(function (x) { return x.c.nome; }).join(', ')), '#00e5c0') : '')
          + '</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;padding:16px 18px;">';
        if (!vis.length) h += '<div style="color:var(--dim,#5f7a9c);font-size:12.5px;font-style:italic;">Sem sugestões nesta sessão.</div>';
        vis.forEach(function (x, ci) {
          var c = x.c, d = x.d, apr = x.status === 'aprovado', rej = x.status === 'rejeitado';
          var li = url(c.linkedin), ig = url(c.instagram), fs = (c.fontes || []).map(url).filter(Boolean);
          var key = si + ':' + (s.candidatos || []).indexOf(c);
          h += '<div data-key="' + key + '" style="position:relative;background:' + (apr ? 'linear-gradient(180deg,rgba(0,229,192,.10),var(--surface,#0b1730))' : 'var(--surface,#0b1730)') + ';border:' + (apr ? '2px solid #00e5c0' : '1px solid var(--border,#1e3555)') + ';border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;opacity:' + (rej ? '.45' : '1') + ';">'
            + '<div style="display:flex;justify-content:space-between;gap:8px;"><div><div style="font:700 14px Manrope,sans-serif;">' + esc(c.nome) + '</div><div style="font-size:12px;color:var(--muted,#8aa4c6);line-height:1.4;margin-top:2px;">' + esc(c.cargo || '') + (c.cargo ? ' · ' : '') + esc(c.empresa || '') + '</div></div>'
            + (c.aderencia != null ? '<div title="Aderência ao tema (0–100)" style="font:700 20px \'Space Grotesk\',sans-serif;color:#00e5c0;">' + esc(Math.round(c.aderencia)) + '</div>' : '') + '</div>'
            + '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + (c.associada ? chip('Empresa associada', '#34d399') : chip('Não associada', '#8aa4c6')) + (apr ? chip('Aprovado', '#00e5c0') : rej ? chip('Rejeitado', '#f87171') : '') + '</div>'
            + '<div style="font-size:12px;color:#c7d6ea;line-height:1.5;">' + esc(c.justificativa || '') + '</div>'
            + (c.observacao ? '<div style="font-size:11.5px;color:#fbbf24;line-height:1.4;">' + esc(c.observacao) + '</div>' : '')
            + '<div style="display:flex;gap:10px;flex-wrap:wrap;font:700 11.5px Manrope,sans-serif;">' + (li ? '<a href="' + li + '" target="_blank" rel="noopener" style="color:#4da6ff;text-decoration:none;">LinkedIn ↗</a>' : '') + (ig ? '<a href="' + ig + '" target="_blank" rel="noopener" style="color:#f472b6;text-decoration:none;">Instagram ↗</a>' : '') + fs.slice(0, 2).map(function (f, i) { return '<a href="' + f + '" target="_blank" rel="noopener" style="color:var(--muted,#8aa4c6);text-decoration:none;">Fonte ' + (i + 1) + ' ↗</a>'; }).join('') + '</div>'
            + (d && d.status !== 'pendente' ? '<div style="font-size:11px;color:var(--dim,#5f7a9c);">' + (apr ? 'Aprovado' : 'Rejeitado') + ' por ' + esc(d.responsavel) + ' em ' + new Date(d.data).toLocaleDateString('pt-BR') + '</div>' : '')
            + '<div style="display:flex;gap:8px;margin-top:auto;padding-top:4px;">' + btn('✓ Aprovado', 'aprovado', '#00e5c0', apr) + btn('✕ Rejeitado', 'rejeitado', '#f87171', rej) + (apr || rej ? '<button data-act="desfazer" style="margin-left:auto;background:none;border:none;color:var(--dim,#5f7a9c);font:600 11.5px Manrope,sans-serif;cursor:pointer;">desfazer</button>' : '') + '</div>'
            + '</div>';
        });
        h += '</div></div>';
      });
      if (!algum) h += '<div style="padding:40px;text-align:center;color:var(--dim,#5f7a9c);">Nenhuma sugestão com esse filtro.</div>';
    }
    h += '</div>';
    var sc = painel.querySelector('#palBody'); var top = sc.scrollTop; sc.innerHTML = h; sc.scrollTop = top;
  }

  function onClick(e) {
    var t = e.target.closest('button'); if (!t || !painel.contains(t)) return;
    if (t.hasAttribute('data-pil')) { st.pilar = t.getAttribute('data-pil'); render(); return; }
    if (t.hasAttribute('data-st')) { st.status = t.getAttribute('data-st'); render(); return; }
    var act = t.getAttribute('data-act'); if (!act) return;
    var card = t.closest('[data-key]'); if (!card) return;
    var k = card.getAttribute('data-key').split(':'), lista = (st.dados.sessoes || []).filter(function (s) { return st.pilar === 'todos' || s.pilar === st.pilar; });
    var s = lista[+k[0]], c = s && (s.candidatos || [])[+k[1]]; if (!c) return;
    if (act === 'desfazer') desfazer(s, c); else decidir(s, c, act);
  }

  function abrir() {
    var main = document.querySelector('main'); if (!main) return;
    if (!painel || !main.contains(painel)) {
      main.style.position = 'relative';
      painel = document.createElement('div'); painel.id = 'palPainel';
      painel.style.cssText = 'position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;background:var(--bg,#081020);color:var(--text,#e9f1fb);font-family:Manrope,sans-serif;';
      painel.innerHTML = '<header style="flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 26px;border-bottom:1px solid var(--border,#1e3555);background:var(--surface,#0b1730);">'
        + '<div><h1 style="font:700 19px \'Space Grotesk\',sans-serif;letter-spacing:-.01em;">Palestrantes</h1><p style="font-size:12.5px;color:var(--muted,#8aa4c6);margin-top:2px;">3 sugestões do agente por sessão · aprove ou rejeite para registrar a curadoria</p></div>'
        + '<button id="palReload" style="display:flex;align-items:center;gap:7px;padding:10px 16px;border:1px solid var(--border2,#274168);border-radius:10px;cursor:pointer;font:700 12.5px Manrope,sans-serif;background:rgba(0,229,192,.08);color:#00e5c0;">↻ Atualizar</button></header>'
        + '<div id="palBody" style="flex:1;overflow-y:auto;"></div>'
        + '<div id="palToast" style="position:absolute;right:24px;bottom:24px;padding:12px 16px;border-radius:10px;border:1px solid #00e5c0;font:600 12.5px Manrope,sans-serif;color:#e9f1fb;opacity:0;transition:opacity .3s;pointer-events:none;max-width:360px;"></div>';
      main.appendChild(painel);
      painel.addEventListener('click', onClick);
      painel.querySelector('#palReload').onclick = function () { st.carregado = false; render(); carregar(); };
    }
    painel.style.display = 'flex'; st.aberto = true; marcar(true);
    if (!st.carregado) carregar(); render();
  }
  function fechar() { if (painel) painel.style.display = 'none'; st.aberto = false; marcar(false); }
  function marcar(on) {
    if (!botao) return;
    botao.style.background = on ? 'rgba(0,229,192,0.12)' : 'transparent';
    botao.style.color = on ? '#00e5c0' : '#8aa4c6';
    botao.style.borderLeft = '3px solid ' + (on ? '#00e5c0' : 'transparent');
    var nav = botao.parentNode; if (!nav) return;
    Array.prototype.forEach.call(nav.querySelectorAll('button'), function (b) {
      if (b === botao) return;
      if (on) { if (b._palBg == null) { b._palBg = b.style.background; b._palFg = b.style.color; b._palBl = b.style.borderLeft; } b.style.background = 'transparent'; b.style.color = '#8aa4c6'; if (b.style.borderLeft) b.style.borderLeft = '3px solid transparent'; }
      else if (b._palBg != null) { b.style.background = b._palBg; b.style.color = b._palFg; b.style.borderLeft = b._palBl; b._palBg = null; }
    });
  }
  function instalar() {
    if (document.getElementById('navPalestrantes')) return;
    var nav = document.querySelector('aside nav'); if (!nav) return;
    var ref = null;
    Array.prototype.forEach.call(nav.querySelectorAll('button'), function (b) { if (/Grupos Focais/.test(b.textContent)) ref = b; });
    if (!ref) return;
    botao = ref.cloneNode(true); botao.id = 'navPalestrantes'; botao.removeAttribute('onclick');
    botao.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg> Palestrantes';
    nav.appendChild(botao);
    marcar(false);
    botao.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); abrir(); });
    nav.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && b !== botao && st.aberto) fechar(); }, true);
  }
  setInterval(function () {
    try {
      instalar();
      if (st.aberto && painel && !document.body.contains(painel)) { painel = null; abrir(); }
    } catch (e) { /* nunca interromper o dashboard */ }
  }, 600);
})();
