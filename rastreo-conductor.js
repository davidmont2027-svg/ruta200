let active;
function clearTracking() {
 const run=active;
 active=null;
 if(run)navigator.geolocation.clearWatch(run.watch);
 return run;
}
export async function stopTracking(horario,call) {
 if(active?.horario===horario) {
  const run=clearTracking();
  await run.pending;
 }
 await call('r200_rastreo_conductor',{p_horario:horario,p_accion:'detener'});
}
export function trackingControls(horario,call) {
 const box=document.createElement('div');
 const button=document.createElement('button');
 const status=document.createElement('p');
 button.type='button';
 button.textContent=active?.horario===horario?'Detener ubicación':'Compartir ubicación del carro';
 status.setAttribute('role','status');
 box.append(button,status);
 button.onclick=async()=>{
  if(active?.horario===horario || button.textContent==='Detener ubicación'){
   button.disabled=true;
   try {
    await stopTracking(horario,call);
    button.textContent='Compartir ubicación del carro';
    status.textContent='Ubicación detenida.';
   } catch {
    status.textContent='No se confirmó la detención. Reintenta al recuperar la conexión.';
   } finally {button.disabled=false;}
   return;
  }
  if(!navigator.geolocation){
   status.textContent='El navegador no ofrece acceso a la ubicación.';
   return;
  }
  if(active){status.textContent='Primero detén la ubicación de la otra salida.';return;}
  if(!confirm('Durante el viaje, los familiares con un enlace podrán ver la ubicación del carro. Mantén abierta esta pantalla mientras compartes. ¿Iniciar ubicación?'))return;
  const run={horario,lastSent:0,started:false,pending:null};
  active=run;
  button.textContent='Detener ubicación';
  status.textContent='Esperando al GPS…';
  run.watch=navigator.geolocation.watchPosition(({coords,timestamp})=>{
   if(active!==run || run.pending || Date.now()-run.lastSent<10000 || Date.now()-timestamp>30000)return;
   run.lastSent=Date.now();
   run.pending=call('r200_rastreo_conductor',{
    p_horario:horario,p_accion:run.started?'actualizar':'iniciar',
    p_lat:coords.latitude,p_lon:coords.longitude
   }).then(ok=>{
    if(active!==run)return;
    if(!ok){
     clearTracking();
     button.textContent='Compartir ubicación del carro';
     status.textContent='El rastreo de esta salida ya no está disponible.';
     return;
    }
    run.started=true;
    status.textContent='Ubicación compartida. Último envío '+new Date().toLocaleTimeString('es-MX')+'.';
   }).catch(()=>{
    if(active===run)status.textContent='Sin conexión. Se intentará enviar la siguiente ubicación.';
   }).finally(()=>{run.pending=null;});
  },error=>{
   if(active!==run)return;
   if(error.code===1){
    clearTracking();
    if(!run.started)button.textContent='Compartir ubicación del carro';
    status.textContent='Permite el acceso al GPS para seguir enviando ubicación.';
   } else status.textContent='Esperando una ubicación del GPS.';
  },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 };
 return box;
}
