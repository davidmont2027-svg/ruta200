import {rpc} from './r200.js';

const form = document.getElementById('rastrear');
const input = document.getElementById('folio');
const aviso = document.getElementById('aviso');
const resultado = document.getElementById('resultado');
const button = form.querySelector('button');
const pasos = [...document.querySelectorAll('#progreso li')];
const fecha = new Intl.DateTimeFormat('es-MX', {dateStyle:'medium', timeStyle:'short'});

async function buscar() {
  if (button.disabled) return;
  const folio = input.value.trim().toUpperCase();
  resultado.hidden = true;
  if (!/^R200-[0-9A-F]{20}$/.test(folio)) {
    aviso.textContent = 'Revisa el folio que te compartió Ruta 200.';
    return;
  }

  history.replaceState(null, '', '#' + folio);
  aviso.textContent = 'Buscando tu paquete…';
  button.disabled = true;
  try {
    const paquete = await rpc('r200_rastrear_paquete', {p_folio:folio});
    if (!paquete) {
      aviso.textContent = 'No encontramos ese folio. Revísalo o escríbenos por WhatsApp.';
      return;
    }
    document.getElementById('recorrido').textContent = paquete.origen + ' → ' + paquete.destino;
    document.getElementById('actualizacion').textContent = 'Actualizado: ' + fecha.format(new Date(paquete.actualizado)) + ' (hora de tu celular)';
    pasos.forEach((paso, index) => {
      paso.classList.toggle('hecho', index <= paquete.estado);
      if (index === paquete.estado) paso.setAttribute('aria-current', 'step');
      else paso.removeAttribute('aria-current');
    });
    resultado.hidden = false;
    aviso.textContent = 'Estado: ' + pasos[paquete.estado].textContent;
  } catch {
    aviso.textContent = 'No pudimos consultar el paquete. Intenta de nuevo en un momento.';
  } finally {
    button.disabled = false;
  }
}

form.addEventListener('submit', event => { event.preventDefault(); void buscar(); });
input.value = location.hash.slice(1, 26);
if (input.value) void buscar();
