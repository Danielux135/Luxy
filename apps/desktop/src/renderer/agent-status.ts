// estado del agente tal como lo pinta la pantalla
import type { AgentHostStatus } from '@luxy/shared';

/**
 * aplica un latido al estado del agente.
 *
 * POR QUE EXISTE: el host solo republica el estado entero al cambiar de marcha,
 * al cambiar la configuracion y al redetectar los CLI. En el instante en que
 * pasa a «en marcha» el agente acaba de arrancar y su `lastHeartbeatAt` todavia
 * es null, asi que «Ultimo latido» se quedaba en «nunca» para siempre y
 * `HeartbeatTrace` dibujaba un pulso que no llegaba nunca. El evento
 * `heartbeat.updated` si llega al renderer; lo que faltaba era mirarlo.
 *
 * Devuelve el MISMO objeto cuando no hay nada que anotar, para no repintar sin
 * motivo: sin agente no hay donde ponerlo, y repetir la misma marca no es
 * noticia.
 */
export function applyHeartbeat(status: AgentHostStatus, at: string): AgentHostStatus {
  if (status.agent === null) return status;
  if (status.agent.lastHeartbeatAt === at) return status;
  return { ...status, agent: { ...status.agent, lastHeartbeatAt: at } };
}
