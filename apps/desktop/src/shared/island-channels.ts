// el preload aislado sólo expone estos verbos concretos.
export const ISLAND_CHANNELS = {
  state: 'luxy:island:state',
  changed: 'luxy:island:changed',
  action: 'luxy:island:action',
  settings: 'luxy:island:settings',
  settingsChanged: 'luxy:island:settings-changed',
  configure: 'luxy:island:configure',
  showSettings: 'luxy:island:show-settings',
  enable: 'luxy:island:enable',
  open: 'luxy:island:open',
  activity: 'luxy:island:activity',
  destination: 'luxy:island:destination',
} as const;
