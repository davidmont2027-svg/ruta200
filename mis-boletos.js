import {readLocal,ticketLink} from './r200.js';
const entries=readLocal('r200-tickets',[]);
const tickets=Array.isArray(entries)?entries.filter(ticket=>/^[a-f0-9]{64}$/.test(ticket?.key)):[];
const list=document.getElementById('boletos');
document.getElementById('estado').textContent=tickets.length?
 'Boletos guardados en este dispositivo. Abre uno para consultar su estado y horario actual.':
 'Todavía no hay boletos guardados aquí. Si tienes tu enlace de reserva, ábrelo una vez para guardar el boleto en este dispositivo.';
for(const ticket of tickets){
 const item=document.createElement('li');
 const link=document.createElement('a');
 const route=ticket.origen&&ticket.destino?ticket.origen+' → '+ticket.destino:'Boleto RUTA 200';
 const date=typeof ticket.fecha==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(ticket.fecha)?ticket.fecha.split('-').reverse().join('/'):'';
 link.href=ticketLink(ticket.key);
 const folio=typeof ticket.folio==='string'&&ticket.folio.startsWith('R200-')?ticket.folio:'';
 link.textContent=[route,date,folio].filter(Boolean).join(' · ');
 item.append(link);
 list.append(item);
}