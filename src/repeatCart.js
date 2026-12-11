export function repeatCart(order, catalog) {
  const restaurant = catalog.find(entry => entry.id === order.restaurantId);
  if (!restaurant) throw new Error('Заведение больше не принимает заказы.');
  const cart = {};
  const missing = [];
  for (const line of order.items) {
    const item = restaurant.menu.find(entry => entry.id === line.menuItemId && entry.is_available);
    if (item) cart[item.id] = (cart[item.id] || 0) + line.quantity;
    else missing.push(line.name);
  }
  const warning = missing.length ? 'Сейчас недоступны: ' + missing.join(', ') + '.' : '';
  if (!Object.keys(cart).length) throw new Error(warning || 'В этом заказе нет блюд для повтора.');
  return { cart, warning };
}
