import { describe, expect, it } from 'vitest';
import { studioMachineSchema } from '@luxy/shared';
import { isLocalMachine, studioMachinesWithAgent } from './studio-machines.js';

const local = { machineId: '22222222-2222-4222-8222-222222222222', machineName: 'local' };
const machine = studioMachineSchema.parse({
  id: local.machineId,
  name: local.machineName,
  projects: ['demo'],
  online: true,
  enabled: true,
  providers: ['claude'],
});
const remote = { ...machine, name: 'remoto', id: '11111111-1111-4111-8111-111111111111' };

describe('proveedores de cada máquina en Studio', () => {
  it('toma la lista completa de Privado para el equipo local y conserva la del remoto', () => {
    const providers = ['claude', 'nanogpt', 'ollama', 'conexion-personal'];
    const result = studioMachinesWithAgent([remote, machine], local, {
      machineName: 'local',
      providers,
    });
    expect(result[0]).toBe(remote);
    expect(result[1]?.providers).toEqual(providers);
    expect(machine.providers).toEqual(['claude']);
  });

  it('distingue un agente parado, otro perfil y un anuncio sin proveedores', () => {
    const machines = [machine];
    expect(studioMachinesWithAgent(machines, local, null)).toBe(machines);
    expect(studioMachinesWithAgent(machines, local, { machineName: 'remoto', providers: [] })).toBe(
      machines,
    );
    expect(
      studioMachinesWithAgent(machines, local, { machineName: 'local', providers: [] })[0]
        ?.providers,
    ).toEqual([]);
  });

  it('usa el nombre único en perfiles históricos y da prioridad al id de registro', () => {
    expect(isLocalMachine(machine, { machineName: 'local' })).toBe(true);
    expect(isLocalMachine(remote, { machineName: 'local' })).toBe(false);
    expect(isLocalMachine(remote, { machineName: 'remoto', machineId: local.machineId })).toBe(
      false,
    );
    expect(isLocalMachine(null, local)).toBe(false);
  });
});
