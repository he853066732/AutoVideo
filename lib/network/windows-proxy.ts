export interface WindowsProxySettings {
  enabled: boolean;
  server?: string;
  bypass?: string;
}

type ProxyEnvironment = Partial<Pick<NodeJS.ProcessEnv, "HTTP_PROXY" | "HTTPS_PROXY" | "NO_PROXY">>;

function toProxyUrl(value?: string) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

function proxyForProtocol(server: string, protocol: "http" | "https") {
  if (!server.includes("=")) return server;
  const values = new Map(
    server.split(";").flatMap((part) => {
      const [name, ...rest] = part.split("=");
      const value = rest.join("=").trim();
      return name && value ? [[name.trim().toLowerCase(), value] as const] : [];
    }),
  );
  return values.get(protocol);
}

function noProxyValue(bypass?: string) {
  const values = (bypass ?? "").split(";")
    .map((item) => item.trim())
    .filter((item) => item && item !== "<local>");
  return values.length > 0 ? [...new Set(values)].join(",") : undefined;
}

function hasProxy(environment: Partial<NodeJS.ProcessEnv>, name: "HTTP_PROXY" | "HTTPS_PROXY" | "NO_PROXY") {
  return Boolean(environment[name] || environment[name.toLowerCase()]);
}

export function buildWindowsProxyEnvironment(
  settings: WindowsProxySettings,
  existing: Partial<NodeJS.ProcessEnv> = process.env,
): ProxyEnvironment {
  if (!settings.enabled || !settings.server?.trim()) return {};
  const result: ProxyEnvironment = {};
  const httpProxy = toProxyUrl(proxyForProtocol(settings.server, "http"));
  const httpsProxy = toProxyUrl(proxyForProtocol(settings.server, "https"));
  const noProxy = noProxyValue(settings.bypass);
  if (httpProxy && !hasProxy(existing, "HTTP_PROXY")) result.HTTP_PROXY = httpProxy;
  if (httpsProxy && !hasProxy(existing, "HTTPS_PROXY")) result.HTTPS_PROXY = httpsProxy;
  if (noProxy && !hasProxy(existing, "NO_PROXY")) result.NO_PROXY = noProxy;
  return result;
}
