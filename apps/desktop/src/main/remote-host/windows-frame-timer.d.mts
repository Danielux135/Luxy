export function openWindowsFrameTimer(): Promise<{
  wait(delayMs: number): Promise<void>;
  close(): void;
}>;
