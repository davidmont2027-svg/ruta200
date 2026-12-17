const contenedor = document.getElementById('villancico');
if (contenedor && document.documentElement.classList.contains('ruta-navidad')) {
  const video = document.createElement('iframe');
  video.title = 'El Burrito Sabanero · Primeros 20 segundos';
  video.allow = 'autoplay; encrypted-media; fullscreen';
  video.referrerPolicy = 'strict-origin-when-cross-origin';
  video.src = 'https://www.youtube-nocookie.com/embed/AKDx7smaPaU?start=0&end=20&autoplay=1&playsinline=1&controls=1&rel=0';
  contenedor.prepend(video);
  contenedor.hidden = false;
}
