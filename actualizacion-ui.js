// Aviso de actualizacion dentro de Nexo
(() => {
  const api = window.electronAPI?.actualizaciones; if (!api) return;
  const crea = (e, c, t) => { const x = document.createElement(e); if (c) x.className = c; if (t) x.textContent = t; return x; };
  const caja = crea('section', 'act-aviso'); caja.setAttribute('role', 'status'); caja.hidden = true; document.body.append(caja);
  let pospuesta = null, reloj;
  const boton = (texto, principal, fn) => { const b = crea('button', principal ? 'act-btn act-btn-si' : 'act-btn', texto); b.type = 'button'; b.onclick = fn; return b; };
  const cerrar = () => { caja.hidden = true; };

  async function instalar(e) {
    const b = e.currentTarget, activos = await window.electronAPI.getAgentActivity().catch(() => []);
    if (activos.length && !b.dataset.seguro) {
      b.dataset.seguro = '1'; b.textContent = 'Actualizar igualmente';
      caja.querySelector('.act-nota').textContent = 'Hay agentes trabajando. Si actualizas ahora, se detendrán.'; return;
    }
    api.instalar();
  }
  function pinta(s) {
    clearTimeout(reloj);
    if (s.fase === 'nada' || (s.fase === 'disponible' && pospuesta === s.version)) return cerrar();
    caja.replaceChildren(); caja.classList.toggle('act-error', s.fase === 'error');
    const pie = crea('div', 'act-pie'), titulo = t => caja.append(crea('strong', '', t)), texto = (t, c) => caja.append(crea('p', c, t));
    if (s.fase === 'disponible') {
      titulo('Actualización disponible'); texto(`Nexo ${s.version}`, 'act-version');
      if (s.notas) texto(s.notas, 'act-notas');
      texto(s.completa ? 'Esta versión necesita el instalador completo. Se abrirá la página de descarga.' : `Descarga de ${s.mb} MB. Nexo se reiniciará y se cerrarán las consolas abiertas.`, 'act-nota');
      pie.append(boton('Más tarde', false, () => { pospuesta = s.version; cerrar(); }), s.completa ? boton('Ir a la descarga', true, () => api.instalar()) : boton('Actualizar', true, instalar));
    } else if (s.fase === 'descargando') {
      titulo(`Descargando Nexo ${s.version}`); const b = crea('div', 'act-barra'), r = crea('i'); r.style.width = `${s.porcentaje}%`; b.append(r); caja.append(b); texto(`${s.porcentaje}%`, 'act-nota');
    } else if (s.fase === 'instalando') { titulo('Instalando'); texto('Nexo se reiniciará en un momento.', 'act-nota'); }
    else if (s.fase === 'buscando') titulo('Buscando actualizaciones');
    else {
      titulo(s.fase === 'error' ? 'No se ha actualizado' : s.fase === 'hecha' ? 'Nexo está actualizado' : 'Ya tienes la última versión');
      texto(s.fase === 'error' ? s.mensaje : `Versión ${s.version}`, 'act-nota'); pie.append(boton('Cerrar', false, cerrar));
      if (s.fase !== 'error') reloj = setTimeout(cerrar, 6000);
    }
    if (pie.childElementCount) caja.append(pie); caja.hidden = false;
  }
  api.alCambiar(pinta);
  api.estado().then(s => {
    const m = document.getElementById('nexo-version');
    if (m) { m.textContent = `nexo agents · v${s.actual}`; m.title = 'Buscar actualizaciones'; m.onclick = () => { pospuesta = null; api.buscar(); }; }
    pinta(s);
  });
})();
