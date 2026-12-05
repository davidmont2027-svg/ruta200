import {rpc, today} from './r200.js';

const form = document.querySelector('#form-buscador');
const origin = document.querySelector('#buscar-origen');
const destination = document.querySelector('#buscar-destino');
const date = document.querySelector('#buscar-fecha');
const seats = document.querySelector('#buscar-asientos');
const results = document.querySelector('#resultados-salidas');
const heading = document.querySelector('#titulo-resultados');
const status = document.querySelector('#estado-busqueda');
const list = document.querySelector('#lista-salidas');
const search = document.querySelector('#boton-buscar');
const help = document.querySelector('#buscar-otro-horario');
let request = 0;

function resetResults() {
  request++;
  results.hidden = true;
  search.disabled = false;
}

function updateRoute() {
  destination.value = origin.value === 'Tepic' ? 'Mezcales' : 'Tepic';
  date.min = today(origin.value);
  if (!date.value || date.value < date.min) date.value = date.min;
  resetResults();
}

document.querySelector('#invertir-ruta').onclick = () => {
  origin.value = destination.value;
  updateRoute();
};
origin.onchange = updateRoute;
date.onchange = seats.onchange = resetResults;
updateRoute();

form.onsubmit = async event => {
  event.preventDefault();
  const current = ++request;
  const filters = {origen: origin.value, fecha: date.value, asientos: Number(seats.value)};
  heading.textContent = filters.origen + ' → ' + destination.value;
  list.replaceChildren();
  help.hidden = true;
  results.hidden = false;
  search.disabled = true;
  status.textContent = 'Buscando salidas…';
  try {
    const trips = await rpc('r200_horarios', {p_fecha: filters.fecha, p_origen: filters.origen});
    if (current !== request) return;
    const hours = new Map();
    for (const trip of trips) {
      const available = Number(trip.disponibles);
      if (available >= filters.asientos) {
        hours.set(trip.hora, (hours.get(trip.hora) || 0) + available);
      }
    }
    for (const [hour, available] of [...hours].sort(([a], [b]) => a.localeCompare(b))) {
      const row = document.createElement('li');
      const details = document.createElement('span');
      const time = document.createElement('strong');
      const [hours, minutes] = hour.split(':');
      const hourNumber = Number(hours);
      time.textContent = (hourNumber % 12 || 12) + ':' + minutes + (hourNumber < 12 ? ' a. m.' : ' p. m.');
      const capacity = document.createElement('small');
      capacity.textContent = available === 1 ? '1 lugar disponible' : available + ' lugares disponibles';
      details.append(time, capacity);
      const choose = document.createElement('a');
      choose.className = 'cta compact';
      choose.href = 'acceso.html?' + new URLSearchParams({...filters, hora: hour});
      choose.textContent = 'Elegir salida';
      row.append(details, choose);
      list.append(row);
    }
    status.textContent = hours.size ? 'Hora local de ' + filters.origen : 'No encontramos una salida con espacio para tu grupo. Prueba otra fecha.';
    const message = 'Hola, Ruta 200. Quiero viajar de ' + filters.origen + ' a ' + destination.value + ' el ' + filters.fecha + ', alrededor de las ___, para ' + filters.asientos + ' personas. ¿Tienen alguna opción?';
    help.href = 'https://wa.me/523348455057?text=' + encodeURIComponent(message);
    help.hidden = false;
    heading.focus();
  } catch {
    if (current === request) status.textContent = 'No pudimos consultar las salidas. Toca Buscar salidas para volver a intentar.';
  } finally {
    if (current === request) search.disabled = false;
  }
};
