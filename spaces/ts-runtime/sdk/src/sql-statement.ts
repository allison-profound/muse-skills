/** Strips leading whitespace and SQL comments. */
function stripLeadingTrivia(sql: string): string {
  let rest = sql;
  for (;;) {
    const trimmed = rest.replace(/^\s+/, "");
    if (trimmed.startsWith("--")) {
      const end = trimmed.indexOf("\n");
      rest = end === -1 ? "" : trimmed.slice(end + 1);
    } else if (trimmed.startsWith("/*")) {
      const end = trimmed.indexOf("*/");
      if (end === -1) {
        return "";
      }
      rest = trimmed.slice(end + 2);
    } else {
      return trimmed;
    }
  }
}

/**
 * Whether `sql` is a single statement that can only read: it starts with
 * SELECT, WITH or VALUES and has no second statement after a semicolon. A
 * semicolon inside a string literal also fails the check, which refuses a
 * read rather than risk running a second statement.
 */
export function isSingleReadStatement(sql: string): boolean {
  const body = stripLeadingTrivia(sql);
  if (!/^(select|with|values)\b/i.test(body)) {
    return false;
  }
  const semicolon = body.indexOf(";");
  return semicolon === -1 || stripLeadingTrivia(body.slice(semicolon + 1)) === "";
}

/**
 * Whether `sql` can change data. A single `SELECT` or `VALUES` can't, and a `WITH` can when it names a
 * write. Everything else is taken to.
 */
export function mayWrite(sql: string): boolean {
  if (!isSingleReadStatement(sql)) return true;
  return /^with\b/i.test(stripLeadingTrivia(sql)) && /\b(?:insert|update|delete|replace)\b/i.test(sql);
}
