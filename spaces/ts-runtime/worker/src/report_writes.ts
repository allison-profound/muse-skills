import type { Client, InArgs, InStatement, Transaction } from "@libsql/client";

import { mayWrite } from "../../sdk/src/sql-statement";

/** `client`, calling `onWrite` whenever a statement that can change data is sent through it. */
export function reportWrites(client: Client, onWrite: () => void): Client {
  const inspect = (statement: InStatement | [string, InArgs?]): void => {
    const sql = typeof statement === "string" ? statement : Array.isArray(statement) ? statement[0] : statement.sql;
    if (mayWrite(sql)) onWrite();
  };
  const watch = <T extends Client | Transaction>(target: T): T =>
    new Proxy(target, {
      get(on, name) {
        const member: unknown = Reflect.get(on, name, on);
        if (typeof member !== "function" || name === "constructor") return member;
        return (...args: unknown[]) => {
          if (name === "execute") inspect(args[0] as InStatement);
          if (name === "batch") (args[0] as InStatement[]).forEach(inspect);
          if (name === "executeMultiple" || name === "migrate") onWrite();
          const result: unknown = member.apply(on, args);
          return name === "transaction" ? (result as Promise<Transaction>).then(watch) : result;
        };
      },
    });
  return watch(client);
}
