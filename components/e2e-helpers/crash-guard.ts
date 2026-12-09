// Crash guard for browser tests that run several flows (containment only: it finds no cause).
export interface CrashPage {
  on(event: 'crash', fn: () => void): unknown;
  close(): Promise<unknown>;
}
export interface CrashGuard {
  flow(name: string): void;
  page<P extends CrashPage>(p: P): P;
  readonly crashed: boolean;
  readonly crashes: string[];
  check(): void;
  closeBounded(page: CrashPage, ms?: number): Promise<void>;
}
export function crashGuard(): CrashGuard {
  let current = 'setup';
  const crashes: string[] = [];
  return {
    flow: (name) => {
      current = name;
    },
    page: (p) => {
      const at = current;
      p.on('crash', () => {
        crashes.push(at);
        console.error(`renderer crashed in ${at}`);
        p.close().catch(() => undefined);
      });
      return p;
    },
    get crashed() {
      return crashes.length > 0;
    },
    crashes,
    check: () => {
      if (crashes.length) throw new Error(`renderer crashed in ${crashes.join(', ')}`);
    },
    closeBounded: async (page, ms = 15_000) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const hung = new Promise<true>((res) => {
        timer = setTimeout(res, ms, true);
      });
      try {
        const r = await Promise.race([page.close().then(() => false, () => false), hung]);
        if (r) throw new Error(`page close hung in ${current} after ${String(ms)} ms`);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

// One fresh guarded page per flow (open `newPage` from one context to keep its stored settings); stops after a crash;
// throws an AggregateError of `<flow>: <message>` failures, or of the crash. It never sets process.exitCode.
export async function eachFreshPage<P extends CrashPage>(
  newPage: () => Promise<P>,
  flows: string[],
  run: (flow: string, page: P) => Promise<unknown>,
  opts: { guard?: CrashGuard; closeMs?: number } = {},
): Promise<CrashGuard> {
  const guard = opts.guard ?? crashGuard();
  const failures: Error[] = [];
  for (const flow of flows) {
    guard.flow(flow);
    const fail = (error: unknown): void => {
      failures.push(new Error(`${flow}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }));
    };
    let page: P;
    try {
      page = guard.page(await newPage());
    } catch (error) {
      fail(error);
      break;
    }
    try {
      await run(flow, page);
    } catch (error) {
      fail(error);
    }
    try {
      await guard.closeBounded(page, opts.closeMs);
    } catch (error) {
      failures.push(error as Error);
      break;
    }
    if (guard.crashed) break;
  }
  if (guard.crashed && !failures.length) failures.push(new Error(`renderer crashed in ${guard.crashes.join(', ')}`));
  if (failures.length) throw new AggregateError(failures, 'Flows failed');
  return guard;
}
