// preload minimo.
//
// se ejecuta con sandbox:true, asi que solo puede usar contextBridge e
// ipcRenderer: nada de fs, path ni child_process. Eso es intencionado.
//
// no se expone ipcRenderer crudo: si el renderer pudiera llamar a cualquier
// canal, la superficie de ataque seria todo el main. Solo salen de aqui los
// verbos concretos del contrato.
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_EVENT, IPC_INVOKE } from '../shared/channels.js';
import type { LuxyBridge } from '../shared/ipc.js';
import { islandStudio } from './island-studio.js';

const bridge: LuxyBridge = {
  ...islandStudio,
  getAppInfo: () => ipcRenderer.invoke(IPC_INVOKE.appInfo),
  openRemoteViewer: (origin) => ipcRenderer.invoke(IPC_INVOKE.remoteViewerOpen, { origin }),
  getAgentStatus: () => ipcRenderer.invoke(IPC_INVOKE.agentStatus),
  startAgent: () => ipcRenderer.invoke(IPC_INVOKE.agentStart),
  stopAgent: (reason?: string) => ipcRenderer.invoke(IPC_INVOKE.agentStop, { reason }),
  restartAgent: () => ipcRenderer.invoke(IPC_INVOKE.agentRestart),
  tailLogs: (count?: number) => ipcRenderer.invoke(IPC_INVOKE.logsTail, { count }),
  openLogsFolder: () => ipcRenderer.invoke(IPC_INVOKE.logsOpenFolder),
  openArtifactFolder: (jobId: string) =>
    ipcRenderer.invoke(IPC_INVOKE.artifactOpenFolder, { jobId }),
  openWorktreeFolder: (worktreePath: string) =>
    ipcRenderer.invoke(IPC_INVOKE.worktreeOpenFolder, { worktreePath }),
  pickFolder: (title?: string) => ipcRenderer.invoke(IPC_INVOKE.pickFolder, { title }),

  getConfig: () => ipcRenderer.invoke(IPC_INVOKE.configGet),
  saveConfig: (config: unknown, providerSecret?: { name: string; value: string }) =>
    ipcRenderer.invoke(IPC_INVOKE.configSave, { config, providerSecret }),
  setSecret: (name: string, value: string) =>
    ipcRenderer.invoke(IPC_INVOKE.secretSet, { name, value }),
  deleteSecret: (name: string) => ipcRenderer.invoke(IPC_INVOKE.secretDelete, { name }),
  scanForSecrets: () => ipcRenderer.invoke(IPC_INVOKE.migrationScan),
  importSecrets: (file: string, names: string[], connectionId?: string | null) =>
    ipcRenderer.invoke(IPC_INVOKE.migrationImport, {
      file,
      names,
      connectionId: connectionId ?? null,
    }),
  deleteMigratedFile: (file: string) =>
    ipcRenderer.invoke(IPC_INVOKE.migrationDeleteFile, { file }),

  detectTools: () => ipcRenderer.invoke(IPC_INVOKE.toolsDetect),
  cliAccounts: (refresh: boolean) => ipcRenderer.invoke(IPC_INVOKE.cliAccountsStatus, { refresh }),
  startCliLogin: (provider: string) => ipcRenderer.invoke(IPC_INVOKE.cliLoginStart, { provider }),
  sendCliLoginCode: (provider: string, code: string) =>
    ipcRenderer.invoke(IPC_INVOKE.cliLoginCode, { provider, code }),
  cancelCliLogin: (provider: string) => ipcRenderer.invoke(IPC_INVOKE.cliLoginCancel, { provider }),
  checkGateway: (gatewayUrl: string) => ipcRenderer.invoke(IPC_INVOKE.gatewayCheck, { gatewayUrl }),
  registerMachine: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.machineRegister, args),
  testConnection: (connectionId: string) =>
    ipcRenderer.invoke(IPC_INVOKE.connectionTest, { connectionId }),
  refreshCatalog: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.catalogRefresh, args),
  readCatalog: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.catalogRead, args),
  resolveApproval: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.approvalResolve, args),
  prepareWorkspace: (projectAlias: string, label: string) =>
    ipcRenderer.invoke(IPC_INVOKE.workspacePrepare, { projectAlias, label }),
  openWorkspaceFolder: (path: string) => ipcRenderer.invoke(IPC_INVOKE.workspaceOpen, { path }),
  getStudioOptions: () => ipcRenderer.invoke(IPC_INVOKE.studioOptions),
  createStudioJob: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.studioJobCreate, args),
  listStudioJobs: (args = { limit: 30 }) => ipcRenderer.invoke(IPC_INVOKE.studioJobsList, args),
  getStudioJob: (jobId: string, includeWorksite?: boolean) =>
    ipcRenderer.invoke(IPC_INVOKE.studioJobGet, { jobId, ...(includeWorksite ? { includeWorksite } : {}) }),
  cancelStudioJob: (jobId: string) => ipcRenderer.invoke(IPC_INVOKE.studioJobCancel, { jobId }),
  rateStudioJob: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.studioJobFeedback, args),
  updateStudioConversation: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.studioConversationUpdate, args),
  deleteStudioConversation: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.studioConversationDelete, args),
  isTrashOwner: () => ipcRenderer.invoke(IPC_INVOKE.trashOwner, {}),
  listStudioTrash: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.studioTrashList, args),
  restoreStudioTrash: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.studioTrashRestore, args),
  requestStudioJobAction: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.studioJobAction, args),

  getVaultStatus: () => ipcRenderer.invoke(IPC_INVOKE.vaultStatus),
  registerVaultAccount: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultAccountRegister, args),
  loginVaultAccount: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultAccountLogin, args),
  linkVaultAccount: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultAccountLink, args),
  logoutVaultAccount: () => ipcRenderer.invoke(IPC_INVOKE.vaultAccountLogout),
  setVaultMediaKey: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaKeySet, args),
  deleteVaultMediaKey: () => ipcRenderer.invoke(IPC_INVOKE.vaultMediaKeyDelete),
  setVaultHordeKey: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultHordeKeySet, args),
  deleteVaultHordeKey: () => ipcRenderer.invoke(IPC_INVOKE.vaultHordeKeyDelete),
  readVaultHordeAccount: () => ipcRenderer.invoke(IPC_INVOKE.vaultHordeAccount),
  listVaultHordeModels: () => ipcRenderer.invoke(IPC_INVOKE.vaultHordeModels),
  saveVaultHordeCharacter: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultHordeCharacterSave, args),
  setVaultCharacterImageProvider: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterImageProvider, args),
  setVaultCharacterImageReview: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterImageReview, args),
  setVaultCharacterImageCast: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterImageCast, args),
  setVaultCharacterReplyGuidance: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterReplyGuidance, args),
  setVaultCharacterPendingPacing: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterPendingPacing, args),
  setVaultCharacterRecentMemories: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterRecentMemories, args),
  previewVaultConversationOwner: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationOwnerPreview, args),
  setVaultConversationOwner: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationOwnerSet, args),
  createVault: (password: string) => ipcRenderer.invoke(IPC_INVOKE.vaultCreate, { password }),
  unlockVault: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultUnlock, args),
  lockVault: () => ipcRenderer.invoke(IPC_INVOKE.vaultLock),
  markVaultPresence: () => ipcRenderer.invoke(IPC_INVOKE.vaultPresence),
  changeVaultPassword: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultChangePassword, args),
  setVaultDeviceUnlock: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultDeviceUnlockSet, { enabled }),
  setVaultAutoLock: (minutes: number) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultAutoLockSet, { minutes }),
  listVaultConversations: () => ipcRenderer.invoke(IPC_INVOKE.vaultConversationList),
  readVaultConversation: (conversationId: string) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationRead, { conversationId }),
  sendVaultMessage: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationSend, args),
  deleteVaultConversation: (conversationId: string) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationDelete, { conversationId }),
  attachVaultMedia: (conversationId: string, caption: string) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultMediaAttach, { conversationId, caption }),
  checkVaultCompatibility: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCompatibility, args),
  listVaultMemory: () => ipcRenderer.invoke(IPC_INVOKE.vaultMemoryList, {}),
  syncVaultCatalog: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultCatalogSync, args),
  syncVaultRelations: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultRelationSync, args),
  listVaultRelations: () => ipcRenderer.invoke(IPC_INVOKE.vaultRelationList, {}),
  updateVaultRelation: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultRelationUpdate, args),
  syncVaultRecaps: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultRecapSync, args),
  listVaultRecaps: () => ipcRenderer.invoke(IPC_INVOKE.vaultRecapList, {}),
  updateVaultRecap: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultRecapUpdate, args),
  forgetVaultSealedMemory: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultConversationMemoryForget, args),
  decideVaultMemoryRelink: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultMemoryRelinkDecide, args),
  getVaultAuxiliary: () => ipcRenderer.invoke(IPC_INVOKE.vaultAuxiliaryGet, {}),
  setVaultAuxiliary: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultAuxiliarySet, args),
  readVaultCharacterInstructions: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterInstructions, args),
  readVaultMemory: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMemoryRead, args),
  excludeFromVaultMemory: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultMemoryExclude, args),
  listVaultMedia: (conversationId: string) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultMediaList, { conversationId }),
  readVaultMedia: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaRead, args),
  trashVaultMedia: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaTrash, args),
  exportVaultMedia: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaExport, args),
  generateVaultMedia: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaGenerate, args),
  readVaultImagePending: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultImagePending, args),
  commitVaultImage: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultImageCommit, args),
  estimateVaultImage: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultImageEstimate, args),
  listVaultImageAttempts: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultImageAttempts, args),
  setVaultMediaCaption: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaCaption, args),
  describeVaultMedia: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultMediaDescribe, args),
  rewriteVaultMediaCaption: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultMediaRewriteCaption, args),
  diagnoseVaultMemory: () => ipcRenderer.invoke(IPC_INVOKE.vaultMemoryDiagnostics, {}),
  probeVision: (args: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultVisionProbe, args),
  createVaultCharacter: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterCreate, args),
  listVaultCharacters: () => ipcRenderer.invoke(IPC_INVOKE.vaultCharacterList),
  forgetVaultCharacter: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterForget, args),
  importVaultCharacter: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterImport, args),
  readVaultCharacterAvatar: (args: unknown) =>
    ipcRenderer.invoke(IPC_INVOKE.vaultCharacterAvatar, args),
  syncVault: (args?: unknown) => ipcRenderer.invoke(IPC_INVOKE.vaultSync, args),
  diagnoseVaultSync: () => ipcRenderer.invoke(IPC_INVOKE.vaultSyncDiagnose, {}),
  setAsideLocalVault: () => ipcRenderer.invoke(IPC_INVOKE.vaultLocalSetAside, {}),
  onVaultLocked: (listener: (payload: unknown) => void) => {
    // el motivo pasa tal cual y sin el IpcRendererEvent: lo valida el renderer
    const handler = (_event: unknown, payload: unknown): void => listener(payload);
    ipcRenderer.on(IPC_EVENT.vaultLocked, handler);
    return () => ipcRenderer.removeListener(IPC_EVENT.vaultLocked, handler);
  },

  onCliLoginUpdate: (listener: (payload: unknown) => void) => {
    const handler = (_event: unknown, payload: unknown): void => listener(payload);
    ipcRenderer.on(IPC_EVENT.cliLoginUpdate, handler);
    return () => ipcRenderer.removeListener(IPC_EVENT.cliLoginUpdate, handler);
  },

  onHordeProgress: (listener) => {
    // el listener del renderer nunca ve el objeto IpcRendererEvent: solo el dato
    const handler = (_event: unknown, payload: unknown): void => {
      listener(payload as Parameters<typeof listener>[0]);
    };
    ipcRenderer.on(IPC_EVENT.hordeProgress, handler);
    return () => ipcRenderer.removeListener(IPC_EVENT.hordeProgress, handler);
  },

  onAgentEvent: (listener) => {
    // el listener del renderer nunca ve el objeto IpcRendererEvent: solo el dato
    const handler = (_event: unknown, payload: unknown): void => {
      listener(payload as Parameters<typeof listener>[0]);
    };
    ipcRenderer.on(IPC_EVENT.agentEvent, handler);
    return () => {
      ipcRenderer.off(IPC_EVENT.agentEvent, handler);
    };
  },
};

contextBridge.exposeInMainWorld('luxy', bridge);
