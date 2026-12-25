import { CircleMarker, MapContainer, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

export default function AdminHeatmap({ heatmap }) {
  return (
    <MapContainer center={[51.129, 71.43]} zoom={12} className="heatmap">
      <TileLayer
        attribution='&copy; OpenStreetMap contributors'
        url={import.meta.env.VITE_MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
      />
      {heatmap.map((point, i) => (
        <CircleMarker
          key={i}
          center={[point.lat, point.lng]}
          radius={Math.min(25, 5 + point.count * 3)}
          pathOptions={{ color: '#40752f', fillColor: '#a6da6a', fillOpacity: 0.55 }}
        />
      ))}
    </MapContainer>
  );
}
