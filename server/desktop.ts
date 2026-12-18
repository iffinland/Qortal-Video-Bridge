import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';

/** Opens a web address in the default browser. */
export const openInBrowser = (url: string) => {
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // No browser opener: the address is in the log.
  }
};

/** Is a Qortal Video Bridge helper already answering at this address? */
export const helperAnswers = async (baseUrl: string) => {
  try {
    const response = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    const body = (await response.json()) as { apiVersion?: unknown };
    return response.ok && typeof body.apiVersion === 'number';
  } catch {
    return false;
  }
};

const LOG_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Without a console window (Windows), keep the output in a log file that is
 * started over when it grows too large.
 */
export const logToFile = (directory: string) => {
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'helper.log');
  let size = 0;
  try {
    size = statSync(file).size;
  } catch {
    // No log yet.
  }
  const stream = createWriteStream(file, {
    flags: size > LOG_MAX_BYTES ? 'w' : 'a',
  });
  const write =
    (level: string) =>
    (...values: unknown[]) => {
      stream.write(
        `${new Date().toISOString()} ${level} ${format(...values)}\n`
      );
    };
  console.log = write('info');
  console.warn = write('warn');
  console.error = write('error');
};
