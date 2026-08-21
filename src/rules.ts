export type Severity = "high" | "medium" | "low";
export type Finding = {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  file: string;
  line?: number;
};

export function parseDiffHunks(diff: string): Array<{ file: string; line: number; text: string }> {
  const out: Array<{ file: string; line: number; text: string }> = [];
  let file = "unknown";
  let newLine = 0;
  for (const raw of diff.split(/\r?\n/)) {
    if (raw.startsWith("+++ b/")) {
      file = raw.slice(6).trim() || "unknown";
      continue;
    }
    if (raw.startsWith("@@")) {
      const m = raw.match(/\+(\d+)/);
      newLine = m ? Number(m[1]) : 0;
      continue;
    }
    if (raw.startsWith("+") && !raw.startsWith("+++")) {
      out.push({ file, line: newLine, text: raw.slice(1) });
      newLine += 1;
      continue;
    }
    if (raw.startsWith("-") && !raw.startsWith("---")) continue;
    if (!raw.startsWith("\\") && !raw.startsWith("diff ") && !raw.startsWith("index ")) {
      newLine += 1;
    }
  }
  return out;
}

export function changedFiles(diff: string): string[] {
  const files = new Set<string>();
  for (const line of diff.split(/\r?\n/)) {
    if (!line.startsWith("+++ b/")) continue;
    const file = line.slice(6).trim();
    if (file && file !== "/dev/null") files.add(file);
  }
  return [...files];
}

const RULES = [
  { ruleId: "delete-no-where", severity: "high" as const, title: "DELETE without WHERE", pattern: /\bDELETE\s+FROM\b(?![\s\S]{0,200}?\bWHERE\b)/i },
  { ruleId: "update-no-where", severity: "high" as const, title: "UPDATE without WHERE", pattern: /\bUPDATE\s+\w+[\s\S]{0,80}?\bSET\b(?![\s\S]{0,200}?\bWHERE\b)/i },
  { ruleId: "truncate", severity: "high" as const, title: "TRUNCATE statement", pattern: /\bTRUNCATE\s+(TABLE\s+)?\w+/i },
  { ruleId: "drop-table", severity: "high" as const, title: "DROP TABLE/DATABASE", pattern: /\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i },
  { ruleId: "sql-concat", severity: "medium" as const, title: "SQL string concatenation", pattern: /(SELECT|INSERT|UPDATE|DELETE)[\s\S]{0,40}(\+|\|\|)/i },
];

export function scan(diff: string): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  for (const row of parseDiffHunks(diff)) {
    for (const rule of RULES) {
      if (!rule.pattern.test(row.text)) continue;
      const key = `${rule.ruleId}:${row.file}:${row.line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        ruleId: rule.ruleId,
        severity: rule.severity,
        title: rule.title,
        detail: row.text.trim().slice(0, 120),
        file: row.file,
        line: row.line,
      });
    }
  }
  return findings;
}
