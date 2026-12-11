export interface Io { out: (l: string) => void; err: (l: string) => void }
export type Exec = (cmd: string, args: string[], input: string) => { status: number | null; output: string }
export function parse(args: string[], bools?: string[]): Record<string, string | true> | null
export function toWsl(p: string): string
export function script(src: string, branch: string, id: string, install: string, check: string): string
export function worktree(args: string[], io: Io): number
export function teardown(args: string[], io: Io): number
export interface Bg { start: (cmd: string, args: string[], dir: string, env?: Record<string, string>) => void; sleep: (ms: number) => void; now: () => number; home: string }
export function queueJob(exec: Exec, win: boolean, label: string): { down?: true; job?: { id: string; label: string }; state?: 'waiting' | 'running'; ms?: number; ahead?: number } | null
export function finish(args: string[], io: Io, exec?: Exec, win?: boolean, bg?: Bg | null): number
export const BUILT_NEW_LINE: string
export function builtNewIgnore(repo: string): { globs: string[]; probs: string[] }
export function newSrcFiles(repo: string, ign?: string[]): string[] | null
export const TIMERS: string[]
export function newExports(repo: string, ign?: string[]): string[] | null
export function searchPart(line: string): string | null
export function searchParts(output: string): string[]
export function builtNew(files: string[], body: string, search?: (words: string) => string): string[]
export const CLAIM_DOCS: string[]
export const CLAIM_WORDS: string[]
export function claimDocs(repo: string): { globs: string[]; probs: string[] }
export function claimLines(repo: string, globs?: string[]): { file: string; n: number; text: string }[] | null
export function isClaim(line: string | { text: string; code?: boolean; built?: boolean }): boolean
export function claimParts(output: string, words: string): string[]
export function planDirs(repo: string): string[]
export function claims(lines: { file: string; n: number; text: string; code?: boolean; built?: boolean }[], search?: ((words: string, cmd?: string) => string) & { many?: (keys: string[]) => Map<string, string> }, dirs?: string[]): string[]
export function claimsCmd(args: string[], io: Io, fallback?: string): number
export function docLines(text: string): { n: number; text: string; code: boolean; built: boolean }[]
export function launch(win: boolean, dir: string): { cmd: string; args: string[]; env: Record<string, string> }
export function byHand(win: boolean, dir: string): string
export const realBg: Bg & { start: (cmd: string, args: string[], dir: string, env?: Record<string, string>, sp?: unknown) => void }
export function kitImports(files: [string, string][]): Map<string, Set<string>>
export function srcImports(repo: string): Map<string, Set<string>>
export function ownImports(repo: string, changed: string[], tests?: boolean): Map<string, Set<string>>
export function adoptionTests(repo: string, base: string, po: { entries: Set<string>; adopt: { at: string; cells: string[] }[] }): { probs: string[]; files: string[] }
export function orders(body: string, imports: Map<string, Set<string>>): { line: string; probs: string[] }
export const E2E_PATHS: string[]
export function e2eNeeded(paths: string[]): string[]
export function e2eCommand(repo: string): { cmd: string; from: string } | { cmd: null; why: string }
