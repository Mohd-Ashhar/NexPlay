import { afterEach, describe, expect, it, vi } from 'vitest';

import { createLogger } from '../../src/lib/logger';

function captureOutput() {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  const lines = (spy: typeof stdout) =>
    spy.mock.calls.map(([chunk]) => JSON.parse(String(chunk)) as Record<string, unknown>);
  return { stdout: () => lines(stdout), stderr: () => lines(stderr) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createLogger', () => {
  it('writes one JSON object per line with time, level and message', () => {
    const output = captureOutput();
    createLogger('info').info('server started', { port: 3000 });

    const [entry] = output.stdout();
    expect(entry).toMatchObject({ level: 'info', message: 'server started', port: 3000 });
    expect(typeof entry?.time).toBe('string');
  });

  it('drops entries below the configured level', () => {
    const output = captureOutput();
    const logger = createLogger('warn');
    logger.debug('noise');
    logger.info('noise');
    logger.warn('kept');

    expect(output.stdout()).toEqual([]);
    expect(output.stderr().map((entry) => entry.message)).toEqual(['kept']);
  });

  it('sends warnings and errors to stderr', () => {
    const output = captureOutput();
    createLogger('debug').error('failed');

    expect(output.stderr()).toHaveLength(1);
    expect(output.stdout()).toHaveLength(0);
  });

  it('serialises Error objects with their name, message and stack', () => {
    const output = captureOutput();
    createLogger('info').error('request failed', { error: new TypeError('bad input') });

    const [entry] = output.stderr();
    expect(entry?.error).toMatchObject({ name: 'TypeError', message: 'bad input' });
    expect((entry?.error as { stack: string }).stack).toContain('TypeError: bad input');
  });

  it('writes nothing at all when silent', () => {
    const output = captureOutput();
    const logger = createLogger('silent');
    logger.error('ignored');

    expect(output.stderr()).toEqual([]);
  });
});
