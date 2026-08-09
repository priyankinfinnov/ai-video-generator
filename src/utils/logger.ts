/**
 * Prepend ISO local timestamps [YYYY-MM-DD HH:mm:ss] to standard console outputs
 * to enable millisecond/second-level correlation with performance telemetry.
 */
let initialized = false;

export function initTimestampLogger(): void {
  if (initialized) return;
  initialized = true;

  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;

  const getTimestamp = (): string => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  console.log = (...args: unknown[]) => {
    originalLog(`[${getTimestamp()}]`, ...args);
  };

  console.warn = (...args: unknown[]) => {
    originalWarn(`[${getTimestamp()}]`, ...args);
  };

  console.error = (...args: unknown[]) => {
    originalError(`[${getTimestamp()}]`, ...args);
  };
}
