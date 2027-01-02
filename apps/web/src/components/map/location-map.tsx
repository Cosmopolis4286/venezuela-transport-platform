'use client';

import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { useEffect, useRef } from 'react';
import { tileConfig } from '@/lib/map-tiles';

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface MapStop extends MapPoint {
  id: string;
  label: string;
}

/** Venezuela, to start the map where the country is. */
const VENEZUELA_CENTER: [number, number] = [7.1, -66.2];
const SELECTED_ZOOM = 14;

/**
 * A map (OpenStreetMap data; tiles from `NEXT_PUBLIC_MAP_TILE_URL`, ADR-406) with a point to mark (ADR-320): click on it, drag the pin or use the
 * device's location, and the coordinates come back through `onChange`. The stops the catalog
 * already has show as dots, so a locality that exists is not proposed again. Without `onChange`
 * it only shows the point (the review).
 */
export function LocationMap({
  value,
  onChange,
  stops = [],
  height = 320,
  label,
}: {
  value: MapPoint | null;
  onChange?: (point: MapPoint) => void;
  stops?: MapStop[];
  height?: number;
  /** What a screen reader hears: the map is not the only way to give the point. */
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const handler = useRef(onChange);
  const latest = useRef(value);
  // Read by the map's own events, so they are kept up to date after each render, not during it.
  useEffect(() => {
    handler.current = onChange;
    latest.current = value;
  });

  // Build the map once; Leaflet needs the browser, so it is loaded here and not on the server.
  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !host.current || map.current) return;
      const start = latest.current;
      const instance = L.map(host.current, {
        center: start ? [start.latitude, start.longitude] : VENEZUELA_CENTER,
        zoom: start ? SELECTED_ZOOM : 6,
        scrollWheelZoom: !!handler.current ? 'center' : true,
      });
      const tiles = tileConfig();
      L.tileLayer(tiles.url, { maxZoom: tiles.maxZoom, attribution: tiles.attribution }).addTo(
        instance,
      );
      for (const stop of stops) {
        L.circleMarker([stop.latitude, stop.longitude], {
          radius: 5,
          weight: 1,
          color: '#0f766e',
          fillColor: '#14b8a6',
          fillOpacity: 0.8,
        })
          .bindTooltip(stop.label)
          .addTo(instance);
      }
      const icon = L.divIcon({
        className: '',
        html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;background:#2563eb;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);transform:rotate(-45deg)"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 22],
      });
      const place = (point: MapPoint) => {
        const at: [number, number] = [point.latitude, point.longitude];
        if (pin.current) pin.current.setLatLng(at);
        else {
          pin.current = L.marker(at, { icon, draggable: !!handler.current, keyboard: false }).addTo(
            instance,
          );
          pin.current.on('dragend', () => {
            const { lat, lng } = pin.current!.getLatLng();
            handler.current?.({ latitude: lat, longitude: lng });
          });
        }
      };
      if (start) place(start);
      if (handler.current) {
        instance.on('click', (event) => {
          const point = { latitude: event.latlng.lat, longitude: event.latlng.lng };
          place(point);
          handler.current?.(point);
        });
      }
      map.current = instance;
      // The pin follows later changes of `value` (the device's location, typed coordinates).
      (instance as LeafletMap & { place?: (p: MapPoint) => void }).place = place;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      pin.current = null;
    };
    // The map is built once; the stops and the first point are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const instance = map.current as (LeafletMap & { place?: (p: MapPoint) => void }) | null;
    if (!instance || !value) return;
    instance.place?.(value);
    instance.setView([value.latitude, value.longitude], Math.max(instance.getZoom(), 12));
  }, [value]);

  return (
    <div
      ref={host}
      role="application"
      aria-label={label}
      style={{ height }}
      className="relative z-0 w-full overflow-hidden rounded-lg border bg-muted"
    />
  );
}
