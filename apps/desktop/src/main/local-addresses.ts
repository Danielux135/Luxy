// Las ventanas de Luxy Remote deniegan todos los permisos, y por eso Chromium cambia
// la dirección local de WebRTC por un nombre «.local». Resolverlo exige recibir
// multidifusión, que el cortafuegos del otro equipo puede descartar. Con la dirección
// real cada extremo envía primero y su cortafuegos deja entrar la respuesta, sin tocar
// ninguna regla (D-119). Sólo la recibe el aparato emparejado, por la señalización.
const FEATURE = 'WebRtcHideLocalIpsWithMdns';

interface CommandLine {
  getSwitchValue(name: string): string;
  appendSwitch(name: string, value: string): void;
}

/** Tiene que llamarse antes de que Electron esté listo: después Chromium ya no lo lee. */
export function offerLocalAddresses(commandLine: CommandLine): void {
  const disabled = commandLine.getSwitchValue('disable-features').split(',').filter(Boolean);
  if (!disabled.includes(FEATURE)) commandLine.appendSwitch('disable-features', [...disabled, FEATURE].join(','));
}
