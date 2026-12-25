import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatCart } from './repeatCart.js';

const catalog = [
  {
    id: 'r1',
    name: 'Зелёный двор',
    menu: [
      { id: 'm1', name: 'Бешбармак', is_available: true },
      { id: 'm2', name: 'Баурсаки', is_available: false },
    ],
  },
];

test('repeatCart builds cart for available items', () => {
  const result = repeatCart(
    { restaurantId: 'r1', items: [{ menuItemId: 'm1', name: 'Бешбармак', quantity: 2 }] },
    catalog
  );
  assert.deepEqual(result.cart, { m1: 2 });
  assert.equal(result.warning, '');
});

test('repeatCart warns about missing items while keeping available ones', () => {
  const result = repeatCart(
    {
      restaurantId: 'r1',
      items: [
        { menuItemId: 'm1', name: 'Бешбармак', quantity: 1 },
        { menuItemId: 'm2', name: 'Баурсаки', quantity: 3 },
      ],
    },
    catalog
  );
  assert.deepEqual(result.cart, { m1: 1 });
  assert.match(result.warning, /Баурсаки/);
});

test('repeatCart throws when all items are unavailable', () => {
  assert.throws(
    () => repeatCart({ restaurantId: 'r1', items: [{ menuItemId: 'm2', name: 'Баурсаки', quantity: 1 }] }, catalog),
    /Баурсаки/
  );
});

test('repeatCart throws when restaurant is closed/missing', () => {
  assert.throws(
    () => repeatCart({ restaurantId: 'closed', items: [{ menuItemId: 'm1', name: 'Бешбармак', quantity: 1 }] }, catalog),
    /не принимает заказы/
  );
});
