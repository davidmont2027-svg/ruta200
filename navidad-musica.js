const audio = document.getElementById('audio-posada');
if (audio && document.documentElement.classList.contains('ruta-navidad')) {
  const gestos = ['touchstart', 'touchmove', 'scroll', 'pointerup', 'touchend', 'click'];
  let ultimoMovimiento = -Infinity;
  function tocar(evento) {
    // Limitar reintentos durante un deslizamiento sin retrasar el toque final.
    if (evento?.type === 'touchmove' || evento?.type === 'scroll') {
      const ahora = performance.now();
      if (ahora - ultimoMovimiento < 500) return;
      ultimoMovimiento = ahora;
    }
    if (!audio.paused || document.hidden) return;
    // Si se bloquea el inicio automático, queda disponible el primer toque.
    audio.play().catch(() => {});
  }
  function retirarGestos() {
    for (const gesto of gestos) document.removeEventListener(gesto, tocar, {capture:true});
  }
  audio.addEventListener('playing', retirarGestos, {once:true});
  for (const gesto of gestos) {
    document.addEventListener(gesto, tocar, {capture:true, passive:true});
  }
  document.addEventListener('play', evento => {
    if (evento.target instanceof HTMLVideoElement) {
      retirarGestos();
      audio.pause();
    }
  }, true);
  window.addEventListener('pagehide', () => audio.pause());
  tocar();
}
