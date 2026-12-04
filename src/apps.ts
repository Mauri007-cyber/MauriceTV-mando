// Las mismas ocho apps que la tele, con su color de marca.
//
// El logo es el SVG recortado a la caja real de la marca (public/logos/mundos),
// el mismo que pinta el panel: se enseña como máscara blanca sobre el color de
// la app. Sin ese recorte, Prime Video (3,26:1 dentro de un viewBox 24x24) y
// Disney+ (1,84:1 en 1041x565) se quedan en un tercio del cuadro y no se leen.
export type AppDef = { id: string; name: string; logo: string; marca: string }

export const APPS: AppDef[] = [
  { id: 'netflix', name: 'Netflix', logo: '/logos/mundos/netflix.svg', marca: '#E50914' },
  { id: 'prime', name: 'Prime Video', logo: '/logos/mundos/primevideo.svg', marca: '#0F9BD7' },
  { id: 'disney', name: 'Disney+', logo: '/logos/mundos/disneyplus.svg', marca: '#1B6CF5' },
  { id: 'max', name: 'Max', logo: '/logos/mundos/max.svg', marca: '#7C5CFF' },
  { id: 'appletv', name: 'Apple TV+', logo: '/logos/mundos/appletv.svg', marca: '#D8D8DC' },
  { id: 'youtube', name: 'YouTube', logo: '/logos/mundos/youtube.svg', marca: '#FF3D3D' },
  { id: 'twitch', name: 'Twitch', logo: '/logos/mundos/twitch.svg', marca: '#9146FF' },
  { id: 'spotify', name: 'Spotify', logo: '/logos/mundos/spotify.svg', marca: '#1ED760' },
]
