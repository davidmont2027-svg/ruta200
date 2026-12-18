export const rutas = {
 Tepic: {origen:'Tepic',destino:'Mezcales',regreso:'Mezcales'},
 Mezcales: {origen:'Mezcales',destino:'Tepic',regreso:'Tepic'},
 'Tepic a Las Juntas': {origen:'Tepic',destino:'Las Juntas, Puerto Vallarta',regreso:'Las Juntas, Puerto Vallarta'},
 'Las Juntas, Puerto Vallarta': {origen:'Las Juntas, Puerto Vallarta',destino:'Tepic',regreso:'Tepic a Las Juntas'}
};
export function claveRuta(valor){return Object.hasOwn(rutas,valor)?valor:'Tepic';}
export function datosRuta(valor){return rutas[claveRuta(valor)];}
export function nombreRuta(valor){const ruta=datosRuta(valor);return ruta.origen+' → '+ruta.destino;}

export function tarifaRuta(valor,modalidad){return (['Tepic a Las Juntas','Las Juntas, Puerto Vallarta'].includes(claveRuta(valor))?300:250)+(modalidad==='media'?50:0);}
