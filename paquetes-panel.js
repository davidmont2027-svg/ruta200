const estados = ['Recibido', 'En camino', 'Listo para recoger', 'Entregado'];
const ciudades = ['Tepic', 'Mezcales', 'Puerto Vallarta'];

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function compartir(folio) {
  const url = new URL('paqueteria.html#' + folio, location.href);
  const mensaje = 'Ruta 200 · Rastrea tu paquete\nFolio: ' + folio + '\n' + url.href;
  const enlace = element('a', 'Compartir seguimiento por WhatsApp ↗');
  enlace.href = 'https://wa.me/?text=' + encodeURIComponent(mensaje);
  enlace.target = '_blank';
  enlace.rel = 'noopener noreferrer';
  return enlace;
}

export function setupPaquetes(call, getData) {
  const el = id => document.getElementById('paquete-' + id);
  const panel = document.getElementById('paquetes-panel');
  const form = el('form');
  const lista = el('lista');
  const aviso = el('aviso');
  const creado = el('creado');
  const conductor = el('conductor');
  let solicitud;
  let payload;
  let version = 0;
  let busy = false;

  for (const campo of ['origen', 'destino']) {
    for (const ciudad of ciudades) el(campo).add(new Option(ciudad, ciudad));
  }
  el('destino').value = 'Mezcales';

  function sync() {
    const data = getData();
    form.hidden = !data?.administrador;
    if (!data?.administrador) return;
    const elegido = conductor.value;
    const visibles = data.conductores;
    if (JSON.stringify(visibles.map(c => [String(c.id), c.nombre])) ===
        JSON.stringify([...conductor.options].slice(1).map(o => [o.value, o.text]))) return;
    conductor.replaceChildren(new Option('Selecciona un conductor', ''));
    for (const c of visibles) conductor.add(new Option(c.nombre, c.id));
    if (visibles.some(c => String(c.id) === elegido)) conductor.value = elegido;
  }

  function reset() {
    version++;
    busy = false;
    panel.open = false;
    form.reset();
    el('destino').value = 'Mezcales';
    aviso.textContent = '';
    lista.replaceChildren();
    creado.replaceChildren();
    solicitud = payload = undefined;
    setBusy(false);
  }

  function setBusy(value) {
    busy = value;
    for (const control of panel.querySelectorAll('button, input, select')) control.disabled = value;
  }

  async function operar(operation) {
    if (busy || !getData()) return;
    const actual = version;
    setBusy(true);
    aviso.textContent = 'Actualizando envíos…';
    try {
      await operation(() => actual === version);
      if (actual !== version) return;
      const filas = await call('r200_listar_paquetes');
      if (actual !== version) return;
      lista.replaceChildren(...filas.map(tarjeta));
      aviso.textContent = filas.length ? '' : 'Todavía no hay paquetes registrados.';
    } catch (error) {
      if (actual === version) aviso.textContent = error.message;
    } finally {
      if (actual === version) setBusy(false);
    }
  }

  function tarjeta(paquete) {
    const card = element('article', '');
    const status = estados[paquete.estado];
    const nombre = getData().conductores.find(c => String(c.id) === String(paquete.conductor_id))?.nombre;
    card.append(
      element('h3', paquete.origen + ' → ' + paquete.destino),
      element('p', paquete.folio + ' · ' + status),
      element('p', 'Recibe: ' + paquete.recibe + ' · ' + paquete.contacto),
      element('p', paquete.descripcion + (nombre ? ' · ' + nombre : '')),
      compartir(paquete.folio)
    );
    if (paquete.estado < estados.length - 1) {
      const siguiente = paquete.estado + 1;
      const avanzar = element('button', 'Marcar: ' + estados[siguiente]);
      avanzar.type = 'button';
      avanzar.className = 'small';
      avanzar.onclick = () => operar(() => call('r200_avanzar_paquete', {p_folio:paquete.folio, p_estado:siguiente}));
      card.append(avanzar);
    }
    return card;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const datos = Object.fromEntries(
      ['origen','destino','recibe','contacto','descripcion','conductor'].map(campo => ['p_' + campo, el(campo).value.trim()])
    );
    if (datos.p_origen === datos.p_destino) {
      aviso.textContent = 'Selecciona un origen y un destino distintos.';
      return;
    }
    if (!solicitud || payload !== JSON.stringify(datos)) {
      solicitud = crypto.randomUUID();
      payload = JSON.stringify(datos);
    }
    void operar(async vigente => {
      const folio = await call('r200_registrar_paquete', {...datos,p_solicitud:solicitud});
      if (!vigente()) return;
      solicitud = payload = undefined;
      form.reset();
      el('destino').value = 'Mezcales';
      creado.replaceChildren(element('p', 'Paquete registrado · ' + folio), compartir(folio));
    });
  });

  const actualizar = () => operar(async () => {});
  el('actualizar').onclick = actualizar;
  panel.addEventListener('toggle', () => { if (panel.open) void actualizar(); });
  return {sync, reset};
}
