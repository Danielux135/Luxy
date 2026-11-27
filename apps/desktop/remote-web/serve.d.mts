import type { Server } from 'node:http';

export function gatewayOrigin(value: string): string;
export function createViewerServer(gateway: string, fetchRemote?: typeof fetch, assetsRoot?: string, observe?: (origin: string) => Promise<string | null>): Server;
export function startViewerServers(gateway: string, assetsRoot?: string): Promise<Server[]>;
export function stopViewerServers(servers: Server[]): Promise<void>;
