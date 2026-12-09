const avisoEstreno = document.getElementById('estreno-app');
const relojEstreno = document.getElementById('estreno-reloj');
const tituloEstreno = document.getElementById('estreno-titulo');
const horaEstreno = Date.parse('2026-12-10T00:00:00-07:00');

if (avisoEstreno && relojEstreno && tituloEstreno) {
  const actualizarReloj = () => {
    const segundos = Math.ceil((horaEstreno - Date.now()) / 1000);
    if (segundos <= 0) {
      tituloEstreno.textContent = '¡Ruta 200 ya está aquí!';
      relojEstreno.hidden = true;
      return false;
    }

    const horas = Math.floor(segundos / 3600);
    const minutos = Math.floor(segundos / 60) % 60;
    const restantes = segundos % 60;
    relojEstreno.textContent = [horas, minutos, restantes]
      .map(valor => String(valor).padStart(2, '0')).join(' : ');
    return true;
  };

  const enCuentaRegresiva = actualizarReloj();
  avisoEstreno.hidden = false;
  if (enCuentaRegresiva) {
    const intervalo = setInterval(() => {
      if (!actualizarReloj()) clearInterval(intervalo);
    }, 250);
  }
} else if (avisoEstreno && Date.now() < Date.parse('2026-12-11T00:00:00-07:00')) {
  avisoEstreno.style.removeProperty('display');
  avisoEstreno.hidden = false;
}
