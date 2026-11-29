export type TrashAccessIssue = 'personal' | 'session' | 'forbidden' | 'service';
export type TrashOwnerCheck =
  | { owner: true }
  | { owner: false; reason: TrashAccessIssue; message: string };
