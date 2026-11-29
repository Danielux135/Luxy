import { GatewayClient } from '@luxy/agent/dist/gateway-client.js';
import type { ConfigStore } from './config-store.js';
import { MACHINE_TOKEN_SECRET, type SecretStore } from './secure-storage.js';

/** los destinos públicos de Studio comparten el token cifrado de la máquina. */
export function studioClient(context: { configStore: Pick<ConfigStore, 'load'>; secretStore: Pick<SecretStore, 'get'> }): GatewayClient {
  const stored = context.configStore.load();
  if (stored === null) throw new Error('Luxy no esta configurado en esta maquina');
  const token = context.secretStore.get(MACHINE_TOKEN_SECRET) ?? stored.machineToken;
  if (token === undefined) throw new Error('falta el token de maquina; vuelve a registrar esta instalacion');
  return new GatewayClient({ gatewayUrl: stored.gatewayUrl, machineToken: token });
}
