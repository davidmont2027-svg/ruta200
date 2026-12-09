import {datosRuta,claveRuta,tarifaRuta} from './rutas.js?v=20261209-tarifa';
import {rpc, today} from './r200.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const routeKey = claveRuta(params.get('origen'));
const routeOrigin = datosRuta(routeKey).origen;
const requestedSeats = /^[1-4]$/.test(params.get('asientos') || '') ? params.get('asientos') : '1';
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const destinationFor = key => datosRuta(key).destino;
const dateFormat = new Intl.DateTimeFormat('es-MX', {weekday:'long', day:'numeric', month:'long', timeZone:'UTC'});

if ($('form-buscador')) {
  const origin = $('buscar-origen');
  const date = $('buscar-fecha');
  origin.value = routeKey;
  $('buscar-asientos').value = requestedSeats;
  if (validDate(params.get('fecha'))) date.value = params.get('fecha');
  function updateRoute() {
    $('buscar-destino').value = destinationFor(origin.value);
    $('tarifa-busqueda').textContent = '$'+tarifaRuta(origin.value)+' MXN por asiento · Pago antes de abordar';
    date.min = today(datosRuta(origin.value).origen);
    if (!date.value || date.value < date.min) date.value = date.min;
  }
  origin.onchange = updateRoute;
  $('invertir-ruta').onclick = () => {
    origin.value = datosRuta(origin.value).regreso;
    updateRoute();
  };
  updateRoute();
} else {
  void showResults();
}

async function showResults() {
  const selected = params.get('fecha');
  const firstAvailable = today(routeOrigin);
  const month = params.get('periodo') === 'mes';
  const status = $('estado-busqueda');
  const destination = destinationFor(routeKey);
  $('editar-busqueda').href = 'buscar.html?' + new URLSearchParams({origen:routeKey, asientos:requestedSeats, fecha:selected || ''});
  $('ruta-resultados').textContent = routeOrigin + ' → ' + destination;
  if (!validDate(selected) || (month ? selected.slice(0,7) < firstAvailable.slice(0,7) : selected < firstAvailable)) {
    status.textContent = 'Elige una fecha vigente para buscar.';
    return;
  }
  const dates = [selected];
  if (month) {
    dates.length = 0;
    const cursor = new Date(selected.slice(0,7) + '-01T00:00:00Z');
    while (cursor.toISOString().slice(0,7) === selected.slice(0,7)) {
      const day = cursor.toISOString().slice(0,10);
      if (day >= firstAvailable) dates.push(day);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  const help = $('buscar-otro-horario');
  const timeRequest = month ? ' en ' + new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selected)) : ' el ' + selected;
  help.href = 'https://wa.me/523348455057?text=' + encodeURIComponent(
    'Hola, Ruta 200. Quiero viajar de ' + routeOrigin + ' a ' + destination + timeRequest + ' para ' + requestedSeats + ' personas. ¿Tienen alguna opción?');
  help.hidden = false;
  try {
    const days = [];
    for (let i = 0; i < dates.length; i += 5) {
      const batch = dates.slice(i, i + 5);
      const responses = await Promise.all(batch.map(fecha => rpc('r200_horarios', {p_fecha:fecha, p_origen:routeKey})));
      days.push(...responses);
    }
    days.forEach((trips, index) => renderDay(dates[index], trips));
    status.textContent = $('lista-salidas').children.length
      ? requestedSeats + (requestedSeats === '1' ? ' pasajero' : ' pasajeros') + ' · Hora local de ' + routeOrigin
      : 'No hay salidas con espacio para todo tu grupo. Prueba otra fecha.';
  } catch {
    status.textContent = 'No pudimos consultar las salidas. Vuelve a cargar la página para reintentar.';
  }
}

function renderDay(fecha, trips) {
  const groups = new Map();
  for (const trip of trips) {
    if (Number(trip.disponibles) < Number(requestedSeats)) continue;
    if (!groups.has(trip.hora)) groups.set(trip.hora, []);
    groups.get(trip.hora).push(trip);
  }
  if (!groups.size) return;
  const list = $('lista-salidas');
  const day = document.createElement('li');
  day.className = 'fecha-salidas';
  day.textContent = dateFormat.format(new Date(fecha));
  list.append(day);
  for (const [hour, cars] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const row = document.createElement('li');
    const details = document.createElement('div');
    const time = document.createElement('strong');
    const [hours, minutes] = hour.split(':');
    const number = Number(hours);
    time.textContent = (number % 12 || 12) + ':' + minutes + (number < 12 ? ' a. m.' : ' p. m.');
    const capacity = document.createElement('small');
    const [car] = cars;
    const seats = Number(car.disponibles);
    capacity.textContent = cars.length === 1 ? seats + (seats === 1 ? ' asiento disponible' : ' asientos disponibles')
      : cars.length + ' carros con espacio para tu grupo';
    const vehicle = document.createElement('small');
    vehicle.className = 'datos-carro';
    vehicle.textContent = cars.length === 1
      ? [car.conductor, car.vehiculo].filter(Boolean).join(' · ') || 'Carro disponible'
      : 'Ruta 200 asigna el carro al confirmar';
    const price = document.createElement('small');
    price.className = 'datos-carro';
    price.textContent = '$'+tarifaRuta(routeKey)+' MXN por asiento';
    const choose = document.createElement('a');
    choose.href = 'acceso.html?' + new URLSearchParams({origen:routeKey, fecha, asientos:requestedSeats, hora:hour});
    choose.className = 'cta compact';
    choose.textContent = 'Elegir salida';
    details.append(time, capacity, vehicle, price);
    row.append(details, choose);
    list.append(row);
  }
}
