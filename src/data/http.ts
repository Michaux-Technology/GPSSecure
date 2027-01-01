const HEADERS = { 'User-Agent': 'GPSSecure/1.0', Accept: '*/*' };

/** Réponse d'erreur d'un serveur ; code est le code métier s'il en fournit un. */
export class HttpError extends Error {
  status: number;
  code: number | null;
  constructor(status: number, code: number | null, host: string) {
    super(`Erreur ${status}${code ? ` / ${code}` : ''} (${host})`);
    this.status = status;
    this.code = code;
  }
}

export async function request(url: string, init: RequestInit = {}, timeoutMs = 25000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers }, signal: ctrl.signal });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new HttpError(res.status, body?.error_code ?? null, new URL(url).host);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export const getJson = async (url: string, init?: RequestInit): Promise<any> => (await request(url, init)).json();

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

let preferred = 0;

/**
 * Requête OpenStreetMap. Les serveurs publics sont parfois saturés : sans réponse après 4 s
 * (ou en cas d'erreur), on interroge aussi l'autre et on garde le premier qui répond.
 */
export function overpass(query: string): Promise<any[]> {
  const first = preferred;
  return new Promise((resolve, reject) => {
    let failed = 0;
    let both = false;
    const run = (i: number) =>
      getJson(OVERPASS[i], {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(`[out:json][timeout:20];${query}`),
      }).then(
        (data) => {
          clearTimeout(timer);
          preferred = i;
          resolve(data.elements);
        },
        (e) => {
          if (++failed === OVERPASS.length) reject(e);
          else backup();
        },
      );
    const backup = () => {
      if (both) return;
      both = true;
      clearTimeout(timer);
      void run(1 - first);
    };
    const timer = setTimeout(backup, 4000);
    void run(first);
  });
}
