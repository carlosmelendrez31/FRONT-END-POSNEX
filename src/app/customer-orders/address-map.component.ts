import { afterNextRender, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import type { Map as LeafletMap, Marker } from 'leaflet';

export interface MapPoint { latitude: number; longitude: number; }

const MEXICO: [number, number] = [23.63, -102.55];
const CITY_ZOOM = 14;
const STREET_ZOOM = 16;

/** Mapa de OpenStreetMap con Leaflet. No necesita llave ni permiso de ubicación. */
@Component({
  selector: 'app-address-map',
  standalone: true,
  template: `<div #container class="map" [attr.aria-label]="label()" role="application"></div>`,
  styles: `
    .map { height: 260px; border: 1px solid #e3dfd5; border-radius: 10px; z-index: 0; }
    :host ::ng-deep .map-pin { display: grid; place-items: center; width: 36px; height: 36px; border: 3px solid #fff;
      border-radius: 50%; background: #171614; color: #d5bd8d; box-shadow: 0 2px 8px #0005; font-size: 16px; }
    :host ::ng-deep .map-pin .pi { font-size: 16px; }
    :host ::ng-deep .map-pin.courier { background: #2f6b4a; color: #fff; }
  `
})
export class AddressMapComponent {
  readonly point = input<MapPoint | null>(null);
  /** Zona que se muestra mientras no hay un punto marcado. */
  readonly center = input<MapPoint | null>(null);
  readonly courier = input<MapPoint | null>(null);
  readonly editable = input(false);
  readonly label = input('Mapa de la dirección de entrega');
  readonly pointChange = output<MapPoint>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private readonly map = signal<LeafletMap | null>(null);
  private leaflet?: typeof import('leaflet');
  private pin?: Marker;
  private courierPin?: Marker;
  private framed = false;

  constructor() {
    let destroyed = false;
    afterNextRender(async () => {
      const module = await import('leaflet');
      if (destroyed) return;
      const leaflet = this.leaflet = (module as unknown as { default?: typeof module }).default ?? module;
      const map = leaflet.map(this.container().nativeElement, { scrollWheelZoom: false }).setView(MEXICO, 5);
      leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
      map.on('click', event => {
        if (!this.editable()) return;
        // De lejos no se puede atinar a una casa: el primer toque acerca el mapa.
        if (map.getZoom() < CITY_ZOOM) map.setView(event.latlng, Math.min(map.getZoom() + 4, CITY_ZOOM));
        else this.pointChange.emit({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      });
      this.map.set(map);
    });
    inject(DestroyRef).onDestroy(() => { destroyed = true; this.map()?.remove(); });

    effect(() => {
      const center = this.center();
      if (center) this.map()?.setView([center.latitude, center.longitude], CITY_ZOOM);
    });

    effect(() => {
      const map = this.map();
      const point = this.point();
      const courier = this.courier();
      if (!map || !this.leaflet) return;
      this.pin = this.place(map, this.pin, point, 'pi-home', '');
      this.courierPin = this.place(map, this.courierPin, courier, 'pi-truck', 'courier');
      if (!point) return;
      if (this.editable()) map.setView([point.latitude, point.longitude], Math.max(map.getZoom(), STREET_ZOOM));
      else if (!this.framed || courier) {
        this.framed = true;
        map.fitBounds([point, courier ?? point].map(value => [value.latitude, value.longitude] as [number, number]),
          { padding: [45, 45], maxZoom: STREET_ZOOM });
      }
    });
  }

  private place(map: LeafletMap, marker: Marker | undefined, point: MapPoint | null, icon: string, kind: string): Marker | undefined {
    if (!point) { marker?.remove(); return undefined; }
    const position: [number, number] = [point.latitude, point.longitude];
    if (marker) return marker.setLatLng(position);
    return this.leaflet!.marker(position, {
      interactive: false,
      icon: this.leaflet!.divIcon({ className: '', iconSize: [36, 36], html: `<span class="map-pin ${kind}"><i class="pi ${icon}"></i></span>` })
    }).addTo(map);
  }
}
