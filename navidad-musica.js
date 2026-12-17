const boton = document.querySelector('.posada-musica');
const aviso = document.querySelector('.posada-audio-estado');
const Audio = window.AudioContext || window.webkitAudioContext;

if (boton && Audio && document.documentElement.classList.contains('ruta-navidad')) {
  const titulo = '♫ Escuchar Jingle Bells';
  const pulso = 60 / 126;
  const melodia = [
    [76,1],[76,1],[76,2], [76,1],[76,1],[76,2],
    [76,1],[79,1],[72,1.5],[74,.5],[76,4],
    [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],
    [76,1],[74,1],[74,1],[76,1],[74,2],[79,2],
    [76,1],[76,1],[76,2], [76,1],[76,1],[76,2],
    [76,1],[79,1],[72,1.5],[74,.5],[76,4],
    [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],
    [79,1],[79,1],[77,1],[74,1],[72,4]
  ];
  const acordes = [[48,55,60],[48,55,60],[48,55,60],[48,55,60],
    [53,57,60],[48,55,60],[50,57,62],[43,55,59],
    [48,55,60],[48,55,60],[48,55,60],[48,55,60],
    [53,57,60],[48,55,60],[43,55,59],[48,55,60]];
  let audio;
  let salida;
  let fin;

  function detener() {
    clearTimeout(fin);
    salida?.disconnect();
    salida = undefined;
    boton.textContent = titulo;
    boton.setAttribute('aria-pressed', 'false');
  }

  function campana(nota, tiempo, intensidad, duracion, parciales) {
    const fundamental = 440 * 2 ** ((nota - 69) / 12);
    for (const [multiplo, volumen, caida] of parciales) {
      const tono = audio.createOscillator();
      const envolvente = audio.createGain();
      tono.frequency.value = fundamental * multiplo;
      envolvente.gain.setValueAtTime(.0001, tiempo);
      envolvente.gain.exponentialRampToValueAtTime(intensidad * volumen, tiempo + .012);
      envolvente.gain.exponentialRampToValueAtTime(.0001, tiempo + duracion * caida);
      tono.connect(envolvente).connect(salida);
      tono.start(tiempo);
      tono.stop(tiempo + duracion * caida + .015);
    }
  }

  function tocar() {
    if (salida || audio.state !== 'running') return;
    salida = audio.createGain();
    salida.gain.value = .43;
    salida.connect(audio.destination);
    const inicio = audio.currentTime + .05;
    let posicion = 0;
    for (const [nota, duracion] of melodia) {
      campana(nota, inicio + posicion * pulso, .28, Math.min(1.4, duracion * pulso + .35),
        [[1,1,1],[2,.22,.62],[3.01,.09,.31],[4.13,.05,.22]]);
      posicion += duracion;
    }
    for (const [i, acorde] of acordes.entries()) {
      for (const [j, nota] of acorde.entries()) {
        campana(nota, inicio + (i * 4 + j * 1.25) * pulso, .15, 1.25, [[1,1,1],[2,.11,.45]]);
      }
    }
    boton.textContent = 'Detener música';
    boton.setAttribute('aria-pressed', 'true');
    fin = setTimeout(detener, (posicion * pulso + 1) * 1000);
  }

  boton.hidden = false;
  detener();
  boton.onclick = async () => {
    if (salida) { detener(); return; }
    aviso.textContent = '';
    try {
      audio ??= new Audio();
      await audio.resume();
      tocar();
    } catch {
      aviso.textContent = 'El navegador no pudo reproducir la música.';
    }
  };
  if (!document.hidden) {
    try {
      audio = new Audio();
      if (audio.state === 'running') tocar();
      else if (audio.state === 'suspended') {
        audio.resume().then(tocar).catch(() => {});
      }
    } catch {
      // El botón sigue disponible para iniciar el audio con un toque.
    }
  }
  window.addEventListener('pagehide', detener);
}
