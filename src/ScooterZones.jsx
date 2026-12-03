import { Fragment } from 'react';
import { Circle, CircleMarker, GeoJSON, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';

export const zoneStyles = {
  service: { color: '#238146', fillColor: '#40bb67', fillOpacity: 0.20, dashArray: '6 5', weight: 3 },
  slow: { color: '#ba8708', fillColor: '#ffce32', fillOpacity: 0.65, weight: 1.5 },
  parking: { color: '#2363b1', fillColor: '#71a9ef', fillOpacity: 0.5, weight: 2 },
  no_parking: { color: '#aa5721', fillOpacity: 0.2, weight: 1 },
  no_ride: { color: '#b43636', fillColor: '#dc5555', fillOpacity: 0.28, weight: 1.5 },
};

export function ScooterZones({ zones, onParking }) {
  const map = useMap();
  const city = zones.find(zone => zone.category === 'city');
  const cityParts = city ? (city.geometry.type === 'MultiPolygon' ? city.geometry.coordinates : [city.geometry.coordinates]) : [];
  const outside = { type: 'MultiPolygon', coordinates: [
    [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...cityParts.map(part => part[0])],
    ...cityParts.flatMap(part => part.slice(1).map(hole => [hole])),
  ] };
  const order = { service: 0, slow: 1, no_parking: 2, no_ride: 3, parking: 4 };
  function choose(zone, event) {
    L.DomEvent.stopPropagation(event.originalEvent || event);
    const [lng, lat] = zone.center;
    onParking({ lat, lng });
    map.flyTo([lat, lng], Math.max(map.getZoom(), 18));
  }
  return <>
    {[...zones].sort((a, b) => order[a.kind] - order[b.kind]).map(zone => zone.kind === 'parking' && zone.center ? <Fragment key={zone.id}>
      <Circle center={[zone.center[1], zone.center[0]]} radius={zone.radiusMeters} pathOptions={zoneStyles.parking} bubblingMouseEvents={false}
        eventHandlers={{ click: event => choose(zone, event) }} />
      <CircleMarker center={[zone.center[1], zone.center[0]]} radius={5}
        bubblingMouseEvents={false}
        pathOptions={{ color: '#fff', fillColor: '#2363b1', fillOpacity: 1, weight: 1.5 }}
        eventHandlers={{ click: event => choose(zone, event) }}>
        <Tooltip>{zone.name} · радиус {zone.radiusMeters} м</Tooltip>
      </CircleMarker>
    </Fragment> : <GeoJSON key={zone.id} data={zone.geometry} style={zoneStyles[zone.kind]} interactive={false} />)}
    {city && <GeoJSON key={`outside-${city.id}`} data={outside} interactive={false}
      style={{ color: '#b43636', fillColor: '#dc5555', fillOpacity: 0.12, weight: 0 }} />}
    <button type="button" className="city-map-button" onClick={event => {
      event.stopPropagation();
      if (city) map.fitBounds(L.geoJSON(city.geometry).getBounds(), { padding: [20, 20] });
    }}>Граница Астаны</button>
  </>;
}
