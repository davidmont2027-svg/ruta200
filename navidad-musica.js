const audio = document.getElementById('audio-posada');
const boton = document.getElementById('musica-posada');
if (audio && boton && document.documentElement.classList.contains('ruta-navidad')) {
  const inicio = '♫ Escuchar villancico';
  function tocar() {
    audio.play().catch(error => {
      if (error.name !== 'AbortError') boton.textContent = inicio;
    });
  }
  const gestos = ['pointerup', 'touchend', 'click'];
  function primerToque(evento) {
    if (boton.contains(evento.target) || !audio.paused) return;
    tocar();
  }
  audio.onplaying = () => {
    for (const gesto of gestos) document.removeEventListener(gesto, primerToque, true);
    boton.textContent = 'Pausar música';
  };
  audio.onpause = () => { boton.textContent = inicio; };
  audio.onerror = () => { boton.textContent = 'Reintentar música'; };
  boton.onclick = () => {
    if (audio.error) audio.load();
    if (audio.paused) tocar();
    else audio.pause();
  };
  for (const gesto of gestos) {
    document.addEventListener(gesto, primerToque, {capture:true, passive:true});
  }
  document.addEventListener('play', evento => {
    if (evento.target instanceof HTMLVideoElement) audio.pause();
  }, true);
  window.addEventListener('pagehide', () => audio.pause());
  if (!document.hidden) tocar();
}