// We Wish You a Merry Christmas, arreglo instrumental de la portada.
const boton = document.getElementById('silenciar-navidad');
const Contexto = window.AudioContext || window.webkitAudioContext;
if (boton && Contexto && document.documentElement.classList.contains('ruta-navidad')) {
  const melodia = [
    [67,1],[72,1],[72,.5],[74,.5],[72,.5],[71,.5],[69,1],[69,1],[69,1],
    [74,1],[74,.5],[76,.5],[74,.5],[72,.5],[71,1],[67,1],[67,1],
    [76,1],[76,.5],[77,.5],[76,.5],[74,.5],[72,1],[69,1],[67,.5],[67,.5],
    [69,1],[74,1],[71,1],[72,3]
  ];
  const pulso = .45;
  let audio;
  let iniciado = false;
  const eventos = ['pointerup', 'keydown', 'touchend'];
  function terminar() {
    iniciado = true;
    for (const evento of eventos) document.removeEventListener(evento, iniciar);
    if (audio && audio.state !== 'closed') audio.close().catch(() => {});
    boton.style.display = 'none';
    boton.hidden = true;
  }
  function nota(midi, tiempo, largo, volumen) {
    const frecuencia = 440 * 2 ** ((midi - 69) / 12);
    for (const [factor, nivel] of [[1,1],[2,.16],[3.01,.06]]) {
      const voz = audio.createOscillator();
      const ganancia = audio.createGain();
      voz.frequency.value = frecuencia * factor;
      ganancia.gain.setValueAtTime(.0001, tiempo);
      ganancia.gain.exponentialRampToValueAtTime(volumen * nivel, tiempo + .018);
      ganancia.gain.exponentialRampToValueAtTime(.0001, tiempo + largo);
      voz.connect(ganancia).connect(audio.destination);
      voz.start(tiempo);
      voz.stop(tiempo + largo + .01);
    }
  }
  async function iniciar(evento) {
    if (iniciado || document.hidden || evento?.target.closest?.('video, audio, button, a, summary')) return;
    try {
      audio ??= new Contexto();
      if (audio.state !== 'running') await audio.resume();
      if (iniciado || document.hidden || audio.state !== 'running') return;
      iniciado = true;
      const inicio = audio.currentTime + .04;
      let tiempo = inicio;
      for (const [midi, duracion] of melodia) {
        nota(midi, tiempo, duracion * pulso + .36, .11);
        tiempo += duracion * pulso;
      }
      const bajos = [48,53,50,43,52,53,43,48];
      bajos.forEach((bajo,i) => nota(bajo,inicio + (1 + i * 3) * pulso,1.35,.065));
      boton.hidden = false;
      boton.style.cssText = 'display:block;margin:6px auto;padding:8px 14px;background:#351a2a;color:#fff0c5;border:1px solid #e8bc72;border-radius:20px';
      setTimeout(terminar, (tiempo - inicio + .5) * 1000);
    } catch {
      if (iniciado) terminar();
    }
  }
  boton.onclick = terminar;
  for (const evento of eventos) document.addEventListener(evento, iniciar, {passive:true});
  window.addEventListener('pagehide', terminar, {once:true});
  void iniciar();
}
