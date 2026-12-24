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


(() => {
 if (!document.querySelector(".app-install") || location.hash || /[?&](ticket|boleto|tracking|admin|driver|token|viaje)=/i.test(location.search) || Date.now() >= Date.parse('2027-01-07T00:00:00-07:00')) return;
 const host=document.createElement('div');
 const root=host.attachShadow({mode:'closed'});
 root.innerHTML=`<style>
 dialog{box-sizing:border-box;width:min(89vw,390px);max-height:85dvh;padding:0;border:1px solid #f8db90;border-radius:24px;background:linear-gradient(150deg,#123d89,#061e50);color:white;text-align:center;font:16px/1.45 system-ui;box-shadow:0 16px 60px #00123466}
 dialog::backdrop{background:#00102a99}
 section{padding:20px 22px 0;overflow:auto}
 strong,h2,em{color:#ffe29b}strong{letter-spacing:3px;font-size:14px}
 h2{font: bold clamp(23px,6.6vw,28px)/1.12 Georgia;text-wrap:balance;margin:12px 0}p{margin:12px 0}
 button{border:none;cursor:pointer;font:bold 16px system-ui}
 .x{position:absolute;right:4px;top:4px;width:44px;height:44px;background:transparent;color:white;font-size:26px}
 .close{background:#ffe29b;color:#082559;border-radius:28px;width:85%;padding:13px;margin:16px auto}
 dialog[open]{display:flex;flex-direction:column}
 </style><dialog aria-labelledby="saludo"><button class="x" aria-label="Cerrar saludo">×</button>
 <section><strong>✦ RUTA 200 ✦</strong>
 <h2 id="saludo">¡Feliz Navidad y próspero Año Nuevo!</h2>
 <p>A toda la familia Ruta 200, gracias por compartir el camino.</p>
 <p>A quienes viajan con nosotros, a quienes van al volante y a quienes esperan en casa con los brazos abiertos, les mandamos un abrazo.</p>
 <p>Que en 2027 haya salud en cada hogar y muchos motivos para decir «¡Ya llegué, familia!».</p>
 <em>Kilómetros que nos acercan</em></section>
 <button class="close" autofocus>Cerrar</button></dialog>`;
 document.body.append(host);
 const d=root.querySelector('dialog');
 root.querySelectorAll('button').forEach(b=>b.onclick=()=>d.close());
 d.onclose=()=>host.remove();
 d.showModal();
})();