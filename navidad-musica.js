const audio = document.getElementById('audio-posada');
const boton = document.getElementById('musica-posada');
if (audio && boton && document.documentElement.classList.contains('ruta-navidad')) {
  const inicio = '♫ Escuchar villancico';
  function tocar() {
    audio.play().catch(error => {
      if (error.name !== 'AbortError') boton.textContent = inicio;
    });
  }
  function primerToque(evento) {
    if (evento.target.closest('button, a, video, audio, summary')) return;
    tocar();
  }
  audio.onplaying = () => {
    document.removeEventListener('click', primerToque);
    boton.textContent = 'Pausar música';
  };
  audio.onpause = () => { boton.textContent = inicio; };
  audio.onerror = () => { boton.textContent = 'Reintentar música'; };
  boton.onclick = () => {
    if (audio.error) audio.load();
    if (audio.paused) tocar();
    else audio.pause();
  };
  document.addEventListener('click', primerToque);
  window.addEventListener('pagehide', () => audio.pause());
  if (!document.hidden) tocar();
}