const { sql, route, requireUser, requireUserOrGc, HttpError } = require('../core');

const MAX_PRICE = 1000000;

// Rynek graczy. GET: aktywne oferty. POST: list {item_id, price} | buy {listing_id} | cancel {listing_id}
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    return route('GET', async ({ req }) => {
      const u = await requireUser(req);
      const rows = await sql()`SELECT l.id, l.item, l.price, l.created_at, s.username AS seller, (l.seller_id = ${u.id}) AS mine
                               FROM listings l JOIN users s ON s.id = l.seller_id
                               WHERE l.status = 'active' ORDER BY l.created_at DESC LIMIT 200`;
      return { listings: rows };
    })(req, res);
  }
  return route('POST', async ({ req, body }) => {
    const u = await requireUserOrGc(req);
    const q = sql();

    if (body.action === 'list') {
      const id = Number(body.item_id), price = Math.trunc(Number(body.price));
      if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Zły przedmiot');
      if (!Number.isFinite(price) || price < 1 || price > MAX_PRICE) throw new HttpError(400, 'Cena: 1-' + MAX_PRICE + ' monet');
      const inv = (await q`SELECT inventory FROM users WHERE id = ${u.id}`)[0].inventory;
      const item = inv.find((i) => Number(i.id) === id);
      if (!item) throw new HttpError(404, 'Nie masz takiego przedmiotu');
      const upd = await q`UPDATE users SET inventory = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(inventory) e
                                                         WHERE (e->>'id')::bigint <> ${id})
                          WHERE id = ${u.id} AND EXISTS (SELECT 1 FROM jsonb_array_elements(inventory) e WHERE (e->>'id')::bigint = ${id})
                          RETURNING id`;
      if (!upd.length) throw new HttpError(409, 'Przedmiot już nie jest dostępny');
      await q`INSERT INTO listings (seller_id, item, price) VALUES (${u.id}, ${JSON.stringify(item)}::jsonb, ${price})`;
      return { ok: true };
    }

    const lid = Number(body.listing_id);
    if (!Number.isSafeInteger(lid)) throw new HttpError(400, 'Zła oferta');

    if (body.action === 'cancel') {
      const r = await q`UPDATE listings SET status = 'cancelled' WHERE id = ${lid} AND seller_id = ${u.id} AND status = 'active' RETURNING item`;
      if (!r.length) throw new HttpError(404, 'Nie ma takiej oferty');
      await q`UPDATE users SET inventory = inventory || ${JSON.stringify([r[0].item])}::jsonb WHERE id = ${u.id}`;
      return { ok: true };
    }

    if (body.action === 'buy') {
      const l = await q`UPDATE listings SET status = 'sold', buyer_id = ${u.id}
                        WHERE id = ${lid} AND status = 'active' AND seller_id <> ${u.id} RETURNING seller_id, item, price`;
      if (!l.length) throw new HttpError(409, 'Oferta niedostępna (sprzedana, anulowana albo Twoja)');
      const { seller_id, item, price } = l[0];
      const paid = await q`UPDATE users SET coins = coins - ${price}, coins_spent = coins_spent + ${price}
                           WHERE id = ${u.id} AND coins >= ${price} RETURNING coins`;
      if (!paid.length) {
        await q`UPDATE listings SET status = 'active', buyer_id = NULL WHERE id = ${lid}`;
        throw new HttpError(402, 'Za mało monet');
      }
      await q`UPDATE users SET coins = coins + ${price} WHERE id = ${seller_id}`;
      const got = Object.assign({}, item, { unacknowledged: true });
      await q`UPDATE users SET inventory = inventory || ${JSON.stringify([got])}::jsonb WHERE id = ${u.id}`;
      return { ok: true, coins: paid[0].coins };
    }
    throw new HttpError(400, 'Nieznana akcja');
  })(req, res);
};
