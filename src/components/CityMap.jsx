import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import markerIconUrl from 'leaflet/dist/images/marker-icon.png';
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png';
import 'leaflet/dist/leaflet.css';
import { ScooterZones } from '../ScooterZones';

const marker = L.icon({
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function MapClick({ onPick }) {
  useMapEvents({
    click: e => {
      if (e.originalEvent?.target?.closest?.('.city-map-button')) return;
      onPick(e.latlng);
    },
  });
  return null;
}

function OrderMapLayers({ orders, tab }) {
  return orders.filter(order => order.type === tab).map(order => {
    const coordinates = order.routeGeometry?.coordinates || [
      [order.start.lng, order.start.lat], [order.end.lng, order.end.lat],
    ];
    return (
      <span key={order.id}>
        <Polyline positions={coordinates.map(([lng, lat]) => [lat, lng])} pathOptions={{ color: '#47699a', weight: 4, opacity: 0.8 }} />
        <Marker position={[order.start.lat, order.start.lng]} icon={marker} />
        <Marker position={[order.end.lat, order.end.lng]} icon={marker} />
      </span>
    );
  });
}

export default function CityMap({
  tab,
  activeOrders,
  quote,
  zones,
  activeRental,
  activeReservation,
  scooters,
  start,
  end,
  parkingPoint,
  restaurants,
  onPick,
  onSelectScooter,
  onSelectRestaurant,
}) {
  return (
    <MapContainer center={[51.129, 71.43]} zoom={13} scrollWheelZoom className="map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url={import.meta.env.VITE_MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
      />
      <MapClick onPick={onPick} />
      <OrderMapLayers orders={activeOrders} tab={tab} />
      {quote?.geometry?.coordinates && (
        <Polyline
          positions={quote.geometry.coordinates.map(([lng, lat]) => [lat, lng])}
          pathOptions={{ color: '#287443', weight: 5, opacity: 0.85 }}
        />
      )}
      {tab === 'scooter' && <ScooterZones zones={zones} onParking={onPick} />}
      {tab === 'scooter' && activeRental?.position && (
        <CircleMarker
          center={[activeRental.position.lat, activeRental.position.lng]}
          radius={8}
          pathOptions={{ color: '#fff', fillColor: '#245bb2', fillOpacity: 1, weight: 2 }}
        />
      )}
      {tab === 'scooter' && !activeRental && !activeReservation && scooters.filter(x => x.status === 'available').map(x => (
        <Marker key={x.id} position={[x.lat, x.lng]} icon={marker} eventHandlers={{ click: () => onSelectScooter(x.id) }} />
      ))}
      {start.lat !== '' && tab === 'taxi' && <Marker position={[start.lat, start.lng]} icon={marker} />}
      {tab !== 'scooter' && end.lat !== '' && <Marker position={[end.lat, end.lng]} icon={marker} />}
      {tab === 'scooter' && parkingPoint.lat !== '' && <Marker position={[parkingPoint.lat, parkingPoint.lng]} interactive={false} icon={marker} />}
      {tab === 'food' && restaurants.map(x => (
        <Marker key={x.id} position={[x.lat, x.lng]} icon={marker} eventHandlers={{ click: () => onSelectRestaurant(x.id) }} />
      ))}
      {activeOrders.filter(x => x.type === tab && x.performerPosition).map(x => (
        <Marker key={x.id} position={[x.performerPosition.lat, x.performerPosition.lng]} icon={marker} />
      ))}
    </MapContainer>
  );
}
