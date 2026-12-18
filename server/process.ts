import { spawn } from 'node:child_process';

export interface RunOptions {
  cwd: string;
  signal?: AbortSignal;
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void;
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

const TAIL_LIMIT = 64 * 1024;

/** Keep the end of a long output; the error is usually in the last lines. */
const appendTail = (current: string, chunk: string) => {
  const next = current + chunk;
  return next.length > TAIL_LIMIT ? next.slice(-TAIL_LIMIT) : next;
};

export class ProcessError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
    readonly code: number | null
  ) {
    super(message);
  }
}

/** The most useful line of a failed tool's output for a person to read. */
export const lastErrorLine = (stderr: string) => {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    [...lines].reverse().find((line) => /error/i.test(line)) ||
    lines[lines.length - 1] ||
    ''
  );
};

export const runProcess = (
  binary: string,
  args: string[],
  options: RunOptions
) =>
  new Promise<RunResult>((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd: options.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      signal: options.signal,
      // The helper runs without a console window on Windows; keep tools hidden too.
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    const buffers = { stdout: '', stderr: '' };

    const handle = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (stream === 'stdout') stdout = appendTail(stdout, text);
      else stderr = appendTail(stderr, text);

      if (!options.onLine) return;
      buffers[stream] += text;
      const lines = buffers[stream].split(/\r?\n|\r/);
      buffers[stream] = lines.pop() ?? '';
      for (const line of lines) {
        if (line) options.onLine(line, stream);
      }
    };

    child.stdout.on('data', handle('stdout'));
    child.stderr.on('data', handle('stderr'));
    child.on('error', reject);
    child.on('close', (code) => {
      if (options.onLine) {
        if (buffers.stdout) options.onLine(buffers.stdout, 'stdout');
        if (buffers.stderr) options.onLine(buffers.stderr, 'stderr');
      }
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(
        new ProcessError(
          lastErrorLine(stderr) || `${binary} exited with code ${code}.`,
          stderr,
          code
        )
      );
    });
  });

/** A counting lock: at most `limit` holders at a time, the rest wait in order. */
export class Semaphore {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  get activeCount() {
    return this.active;
  }

  get waitingCount() {
    return this.waiting.length;
  }

  async acquire(signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (this.active < this.limit) {
      this.active += 1;
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const grant = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        const index = this.waiting.indexOf(grant);
        if (index >= 0) this.waiting.splice(index, 1);
        reject(signal?.reason ?? new Error('Cancelled.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiting.push(grant);
    });
  }

  release() {
    const next = this.waiting.shift();
    if (next) {
      // The slot passes straight to the next holder.
      next();
      return;
    }
    this.active = Math.max(0, this.active - 1);
  }
}
