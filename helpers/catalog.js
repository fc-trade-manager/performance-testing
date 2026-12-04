import { fail } from 'k6';
import { parseJson, requestJson } from './http.js';

// complete catalog (pageSize max = 100)
export function fetchAllCards() {
  const first = parseJson(requestJson('GET', '/api/cards?page=1&pageSize=100', null, null, 'setup catalog'));
  if (!first) fail('não foi possível ler o catálogo');
  let cards = first.items;
  for (let p = 2; p <= first.totalPages; p++) {
    cards = cards.concat(parseJson(requestJson('GET', `/api/cards?page=${p}&pageSize=100`, null, null, 'setup catalog')).items);
  }
  if (cards.length < 30) fail(`catálogo com ${cards.length} cartas: suba a API com o seed`);
  return cards;
}

// card w 10k snapshots (RNF04): HOT_CARD_ID, or HOT_CARD_REF (by default: cards-030)
export function findHotCard(cards) {
  if (__ENV.HOT_CARD_ID) return cards.find((c) => c.id === __ENV.HOT_CARD_ID) || { id: __ENV.HOT_CARD_ID, name: 'hot' };
  const ref = __ENV.HOT_CARD_REF || 'cards-030';
  const card = cards.find((c) => c.externalRef === ref);
  if (!card) fail(`carta ${ref} não encontrada no catálogo`);
  return card;
}

export const slim = (cards) => cards.map((c) => ({ id: c.id, name: c.name, rarity: c.rarity, position: c.position, overall: c.overall, externalRef: c.externalRef }));
