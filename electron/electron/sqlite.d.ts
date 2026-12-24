declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string, options?: { readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): { get(...args: any[]): any; all(...args: any[]): any[]; iterate(...args: any[]): Iterable<Record<string, any>>; run(...args: any[]): { changes: number | bigint } };
    close(): void;
  }
  export function backup(sourceDb: DatabaseSync, destination: string): Promise<number>;
}
