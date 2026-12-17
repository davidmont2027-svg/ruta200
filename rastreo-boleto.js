import {rpc,token} from './r200.js';
export function setupTripSharing(key,ticket) {
 const box=document.createElement('section');
 const button=document.createElement('button');
 const status=document.createElement('p');
 const whatsapp=document.createElement('a');
 box.hidden=true;
 button.type='button';
 button.textContent='Compartir mi viaje';
 status.setAttribute('role','status');
 whatsapp.hidden=true;
 whatsapp.textContent='Enviar enlace por WhatsApp';
 whatsapp.rel='noopener noreferrer';
 whatsapp.target='_blank';
 box.append(button,status,whatsapp);
 ticket.after(box);
 let saved;
 try {saved=sessionStorage.getItem('r200-rastreo:'+key);} catch {}
 async function refresh() {
  try {box.hidden=!(await rpc('r200_rastreo_boleto',{p_clave:key}));}
  catch {box.hidden=true;}
 }
 button.onclick=async()=>{
  button.disabled=true;
  whatsapp.hidden=true;
  try {
   const secret=saved||token();
   if(!(await rpc('r200_rastreo_boleto',{p_clave:key,p_enlace:secret}))){
    status.textContent='El conductor aún no comparte ubicación o el viaje ya terminó.';
    return;
   }
   saved=secret;
   try {sessionStorage.setItem('r200-rastreo:'+key,secret);} catch {}
   const link=new URL('seguir-viaje.html#'+secret,location.href);
   whatsapp.href='https://wa.me/?text='+encodeURIComponent('Sigue mi viaje de RUTA 200: '+link.href);
   whatsapp.hidden=false;
   status.textContent='El enlace muestra la ubicación del carro mientras el conductor comparte. Envíalo solo a personas de confianza.';
  } catch {status.textContent='No se pudo preparar el enlace. Reintenta en unos momentos.';}
  finally{button.disabled=false;}
 };
 void refresh();
 setInterval(()=>{if(!document.hidden)void refresh();},15000);
}
