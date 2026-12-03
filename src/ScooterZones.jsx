import { Fragment } from 'react';
import { Circle, CircleMarker, GeoJSON, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';

export const zoneStyles = {
  service: { color: '#315ea0', fillOpacity: 0.025, dashArray: '6 5', weight: 3 },
  parking: { color: '#27803c', fillColor: '#70c779', fillOpacity: 0.3, weight: 2 },
  no_parking: { color: '#aa5721', fillOpacity: 0.2, weight: 1 },
  no_ride: { color: '#b43636', fillColor: '#dc5555', fillOpacity: 0.28, weight: 1.5 },
};

export function ScooterZones({ zones, onParking }) {
  const map = useMap();
  function choose(zone, event) {
    L.DomEvent.stopPropagation(event.originalEvent || event);
    const [lng, lat] = zone.center;
    onParking({ lat, lng });
    map.flyTo([lat, lng], Math.max(map.getZoom(), 18));
  }
  return <>
    {zones.map(zone => zone.kind === 'parking' && zone.center ? <Fragment key={zone.id}>
      <Circle center={[zone.center[1], zone.center[0]]} radius={zone.radiusMeters} pathOptions={zoneStyles.parking} bubblingMouseEvents={false}
        eventHandlers={{ click: event => choose(zone, event) }} />
      <CircleMarker center={[zone.center[1], zone.center[0]]} radius={5}
        bubblingMouseEvents={false}
        pathOptions={{ color: '#fff', fillColor: '#237b37', fillOpacity: 1, weight: 1.5 }}
        eventHandlers={{ click: event => choose(zone, event) }}>
        <Tooltip>{zone.name} · радиус {zone.radiusMeters} м</Tooltip>
      </CircleMarker>
    </Fragment> : <GeoJSON key={zone.id} data={zone.geometry} style={zoneStyles[zone.kind]} interactive={false} />)}
    <button type="button" className="city-map-button" onClick={event => {
      event.stopPropagation();
      const city = zones.find(zone => zone.category === 'city');
      if (city) map.fitBounds(L.geoJSON(city.geometry).getBounds(), { padding: [20, 20] });
    }}>Граница Астаны</button>
  </>;
}
