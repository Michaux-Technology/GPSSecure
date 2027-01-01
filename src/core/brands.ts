const SUPERMARKETS =
  /globus|carrefour|auchan|leclerc|intermarch|super ?u\b|hyper ?u\b|système u|u express|casino|géant|cora\b|lidl|netto|match\b|colruyt|kaufland|marktkauf|supermarkt|edeka|famila|v-markt|\bhit\b|\breal\b|rewe/i;

export const isSupermarket = (name: string) => SUPERMARKETS.test(name);
