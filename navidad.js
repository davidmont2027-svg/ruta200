const partes = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mazatlan',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).formatToParts(new Date());
const valor = tipo => partes.find(parte => parte.type === tipo)?.value;
const fecha = [valor('year'), valor('month'), valor('day')].join('-');
if (fecha >= '2026-12-17' && fecha < '2027-01-07') {
  document.documentElement.classList.add('ruta-navidad');
}
