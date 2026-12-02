const avisoEstreno = document.getElementById('estreno-app');
if (Date.now() < Date.parse('2026-12-11T00:00:00-07:00')) {
  avisoEstreno.style.removeProperty('display');
  avisoEstreno.hidden = false;
}
