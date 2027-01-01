export type VoiceCommand =
  | { kind: 'destination' | 'stop'; text: string }
  | { kind: 'stations' }
  | { kind: 'restaurants' }
  | { kind: 'blocked' };

const STOP = /^(?:(?:ajoute[rz]?|mets|mettre) (?:une )?[ée]tape|[ée]tape|passe[rz]? par)(?: (?:à|a|au|aux|vers|chez)(?= ))? +/i;
const GO =
  /^(?:(?:je (?:veux|voudrais) )?(?:aller|va|allons|rouler)|emm[èe]ne[- ]?(?:moi|nous)|conduis[- ]?(?:moi|nous)|navigue[rz]?|direction|itin[ée]raire)(?: (?:à|a|au|aux|vers|jusqu'à|jusqu'a|chez|pour)(?= ))? +/i;
const PREFIX = /^(?:(?:ajoute[rz]?|trouve[rz]?|cherche[rz]?|je (?:cherche|veux|voudrais)) )?(?:une? |la |des )?/i;
const STATIONS = /^(?:station(?:[- ]service)?s?|essence|gazole|diesel|carburant|faire le plein|pompe à essence)$/i;
const BLOCKED = /^(?:(?:la )?(?:route|rue) (?:est )?(?:barr[ée]e|ferm[ée]e|bloqu[ée]e)|d[ée]viation)$/i;
const RESTAURANTS = /^(?:restaurants?|resto|manger|fast[- ]?food)$/i;

/** Interprète une phrase dictée en français. Sans mot-clé, c'est une destination. */
export function parseCommand(spoken: string): VoiceCommand {
  const phrase = spoken.trim().replace(/[.!?]+$/, '');
  if (BLOCKED.test(phrase)) return { kind: 'blocked' };
  const stop = phrase.match(STOP);
  const rest = stop ? phrase.slice(stop[0].length) : phrase;
  const bare = rest.replace(PREFIX, '');
  if (STATIONS.test(bare)) return { kind: 'stations' };
  if (RESTAURANTS.test(bare)) return { kind: 'restaurants' };
  if (stop) return { kind: 'stop', text: rest };
  return { kind: 'destination', text: phrase.replace(GO, '') };
}
