import {
  studioMachineSchema,
  type AgentStatus,
  type StoredAgentConfig,
  type StudioMachine,
} from '@luxy/shared';

export type MachineIdentity = Pick<StoredAgentConfig, 'machineId' | 'machineName'>;

/** los perfiles anteriores al registro por id conservan el nombre único del gateway */
export function isLocalMachine(
  machine: StudioMachine | null,
  local: MachineIdentity | null,
): boolean {
  if (machine === null || local === null) return false;
  return local.machineId === undefined
    ? machine.name === local.machineName
    : machine.id === local.machineId;
}

/** el agente vivo conoce sus proveedores incluso antes del siguiente latido */
export function studioMachinesWithAgent(
  machines: StudioMachine[],
  local: MachineIdentity | null,
  agent: Pick<AgentStatus, 'machineName' | 'providers'> | null,
): StudioMachine[] {
  if (agent === null || agent.machineName !== local?.machineName) return machines;
  return machines.map((machine) =>
    isLocalMachine(machine, local)
      ? { ...machine, providers: studioMachineSchema.shape.providers.parse(agent.providers) }
      : machine,
  );
}
