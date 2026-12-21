const { sql, route, requireUser, requireUserOrGc, requireAdmin, HttpError, cleanItem, giveItem } = require('../core');

// Sklep. GET: oferty. POST: buy {id} | add {item, price, supply_limit?, ends_at?, once_per_account?} (admin) | remove {id} (admin)
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    return route('GET', async ({ req }) => {
      const u = await requireUser(req);
      const rows = await sql()`SELECT s.id, s.item, s.price, s.supply_limit, s.sold, s.ends_at, s.once_per_account,
                                      EXISTS (SELECT 1 FROM purchases p WHERE p.shop_item_id = s.id AND p.user_id = ${u.id}) AS bought
                               FROM shop_items s
                               WHERE ${u.is_admin} OR s.ends_at IS NULL OR s.ends_at > now()
                               ORDER BY s.created_at DESC`;
      return { items: rows };
    })(req, res);
  }
  return route('POST', async ({ req, body }) => {
    const q = sql();

    if (body.action === 'buy') {
      const u = await requireUserOrGc(req);
      const id = Number(body.id);
      if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Zły przedmiot');
      const s = (await q`SELECT once_per_account FROM shop_items WHERE id = ${id}`)[0];
      if (!s) throw new HttpError(404, 'Nie ma takiego przedmiotu');
      if (s.once_per_account) {
        const had = await q`SELECT 1 FROM purchases WHERE user_id = ${u.id} AND shop_item_id = ${id}`;
        if (had.length) throw new HttpError(409, 'Ten przedmiot można kupić tylko raz na konto');
      }
      const taken = await q`UPDATE shop_items SET sold = sold + 1
                            WHERE id = ${id} AND (supply_limit IS NULL OR sold < supply_limit) AND (ends_at IS NULL OR ends_at > now())
                            RETURNING item, price`;
      if (!taken.length) throw new HttpError(409, 'Wyprzedane albo oferta zakończona');
      const { item, price } = taken[0];
      const paid = await q`UPDATE users SET coins = coins - ${price}, coins_spent = coins_spent + ${price}
                           WHERE id = ${u.id} AND coins >= ${price} RETURNING coins`;
      if (!paid.length) {
        await q`UPDATE shop_items SET sold = sold - 1 WHERE id = ${id}`;
        throw new HttpError(402, 'Za mało monet');
      }
      await q`INSERT INTO purchases (user_id, shop_item_id) VALUES (${u.id}, ${id})`;
      await giveItem(u.id, item);
      return { ok: true, coins: paid[0].coins };
    }

    await requireAdmin(req);
    if (body.action === 'add') {
      const item = cleanItem(body.item);
      const price = Math.trunc(Number(body.price));
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new HttpError(400, 'Zła cena');
      let limit = null;
      if (body.supply_limit !== undefined && body.supply_limit !== '' && body.supply_limit !== null) {
        limit = Math.trunc(Number(body.supply_limit));
        if (!Number.isFinite(limit) || limit < 1) throw new HttpError(400, 'Zły limit sztuk');
      }
      let ends = null;
      if (body.ends_at) {
        const d = new Date(body.ends_at);
        if (isNaN(d) || d <= new Date()) throw new HttpError(400, 'Zła data zakończenia');
        ends = d.toISOString();
      }
      await q`INSERT INTO shop_items (item, price, supply_limit, ends_at, once_per_account)
              VALUES (${JSON.stringify(item)}::jsonb, ${price}, ${limit}, ${ends}, ${body.once_per_account === true})`;
      return { ok: true };
    }
    if (body.action === 'remove') {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Zły przedmiot');
      await q`DELETE FROM shop_items WHERE id = ${id}`;
      return { ok: true };
    }
    throw new HttpError(400, 'Nieznana akcja');
  })(req, res);
};
