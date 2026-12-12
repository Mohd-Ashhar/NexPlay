/**
 * Minimal structured logger: one JSON object per line, filtered by level. Enough for container
 * log collection without adding a dependency. Never pass secrets (seat tokens, Authorization
 * headers) as context.
 */

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

type LogContext = Record<string, unknown>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

const SEVERITY: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

/** Errors do not serialise with JSON.stringify; keep the useful parts. */
function serialise(context: LogContext): LogContext {
  return Object.fromEntries(
    Object.entries(context).map(([key, value]) => [
      key,
      value instanceof Error
        ? { name: value.name, message: value.message, stack: value.stack }
        : value,
    ]),
  );
}

export function createLogger(level: LogLevel = 'info'): Logger {
  const threshold = SEVERITY[level];

  const write = (
    entryLevel: Exclude<LogLevel, 'silent'>,
    message: string,
    context?: LogContext,
  ) => {
    if (SEVERITY[entryLevel] < threshold) return;
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level: entryLevel,
      message,
      ...(context ? serialise(context) : {}),
    });
    if (entryLevel === 'error' || entryLevel === 'warn') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  };

  return {
    debug: (message, context) => {
      write('debug', message, context);
    },
    info: (message, context) => {
      write('info', message, context);
    },
    warn: (message, context) => {
      write('warn', message, context);
    },
    error: (message, context) => {
      write('error', message, context);
    },
  };
}

export const silentLogger: Logger = createLogger('silent');
