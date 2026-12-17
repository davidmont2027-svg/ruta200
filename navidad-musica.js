const boton = document.querySelector('.posada-musica');
const estado = document.querySelector('.posada-audio-estado');
const Audio = window.AudioContext || window.webkitAudioContext;
if (boton && Audio) {
  let audio;
  let fin;
  let notas = [];
  let estadoAnterior = '♫ Escuchar música navideña';
  const melodia = [72, 76, 79, 81, 79, 76, 74, 77, 81, 79, 77, 74, 72, 76, 79, 84, 81, 79, 76, 72];
  function detener() {
    clearTimeout(fin);
    for (const nota of notas) nota.disconnect();
    notas = [];
    boton.textContent = estadoAnterior;
    boton.setAttribute('aria-pressed', 'false');
  }
  boton.hidden = false;
  boton.setAttribute('aria-pressed', 'false');
  boton.onclick = async () => {
    if (notas.length) { detener(); return; }
    boton.disabled = true;
    estado.textContent = '';
    try {
      audio ??= new Audio();
      await audio.resume();
      const empieza = audio.currentTime + .04;
      for (const [i, nota] of melodia.entries()) {
        const tono = audio.createOscillator();
        const volumen = audio.createGain();
        const tiempo = empieza + i * .32;
        tono.type = 'triangle';
        tono.frequency.value = 440 * 2 ** ((nota - 69) / 12);
        volumen.gain.setValueAtTime(.0001, tiempo);
        volumen.gain.exponentialRampToValueAtTime(.10, tiempo + .023);
        volumen.gain.exponentialRampToValueAtTime(.0001, tiempo + .66);
        tono.connect(volumen).connect(audio.destination);
        tono.start(tiempo);
        tono.stop(tiempo + .68);
        notas.push(tono);
      }
      boton.textContent = 'Detener música';
      boton.setAttribute('aria-pressed', 'true');
      fin = setTimeout(detener, (melodia.length * .32 + .5) * 1000);
    } catch {
      detener();
      estado.textContent = 'El navegador no pudo reproducir la música.';
    } finally {
      boton.disabled = false;
    }
  };
  window.addEventListener('pagehide', detener);
}
