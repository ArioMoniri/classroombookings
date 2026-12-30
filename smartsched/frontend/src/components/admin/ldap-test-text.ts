/**
 * r12 ADM-003: what "Bağlantıyı dene" says. The backend answers codes and the directory library's own English text
 * (`["no_socket_connection", "socket connection error while opening: [Errno 111] Connection refused"]`): the planner
 * reads one plain sentence with the next step, the raw text stays behind "Ayrıntılar" for the directory's administrator.
 */
import type { MessageKey } from "@/lib/i18n";

/** Known texts of the library, the narrowest first; the code alone decides when none fits. */
const BY_TEXT: [code: string, text: RegExp, key: MessageKey][] = [
  ["no_socket_connection", /invalid server address|name or service|getaddrinfo|nodename/i, "crbs.ldap.err.address"],
  ["no_socket_connection", /refused|errno 111/i, "crbs.ldap.err.refused"],
  ["no_socket_connection", /timed? ?out|errno 110/i, "crbs.ldap.err.timeout"],
  ["no_socket_connection", /certificate|ssl|tls/i, "crbs.ldap.err.tls"],
  ["bind_error", /certificate|ssl|tls/i, "crbs.ldap.err.tls"],
  ["bind_error", /invalidcredentials/i, "crbs.ldap.err.credentials"],
];
const BY_CODE: Record<string, MessageKey> = {
  no_server_or_port: "crbs.ldap.err.noServer",
  no_username_or_password: "crbs.ldap.err.noUser",
  no_socket_connection: "crbs.ldap.err.unreachable",
  bind_error: "crbs.ldap.err.bind",
  search_error: "crbs.ldap.err.search",
  search_num_results_error: "crbs.ldap.err.results",
};

export function ldapTestText(errors: readonly string[]): { key: MessageKey; raw: string } | null {
  if (!errors.length) return null;
  const [code, ...rest] = errors;
  const text = rest.join(", ");
  const key = BY_TEXT.find(([c, rx]) => c === code && rx.test(text))?.[2] ?? BY_CODE[code!] ?? "crbs.ldap.err.other";
  return { key, raw: errors.join(", ") };
}
