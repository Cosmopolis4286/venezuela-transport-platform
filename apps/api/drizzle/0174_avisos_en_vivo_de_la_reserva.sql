-- Avisos en vivo de la reserva de autobús (ADR-303): cambios de la reserva, de su pago, del viaje
-- y de la posición del carro se avisan con NOTIFY para que la API los empuje por SSE. El aviso
-- solo lleva ids, nunca coordenadas, montos ni nombres.
CREATE OR REPLACE FUNCTION notify_booking_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'booking_events',
    json_build_object('k', 'booking', 'id', NEW.id, 't', NEW.trip_id)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER bookings_notify
  AFTER INSERT OR UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION notify_booking_change();--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_payment_change() RETURNS trigger AS $$
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    PERFORM pg_notify(
      'booking_events',
      json_build_object('k', 'booking', 'id', NEW.booking_id)::text
    );
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER payments_notify
  AFTER INSERT OR UPDATE OF status ON payments
  FOR EACH ROW EXECUTE FUNCTION notify_payment_change();--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_trip_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'booking_events',
    json_build_object('k', 'trip', 't', NEW.id)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER trips_notify
  AFTER UPDATE OF status ON trips
  FOR EACH ROW EXECUTE FUNCTION notify_trip_change();--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_trip_position_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'booking_events',
    json_build_object('k', 'trip', 't', NEW.trip_id)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER trip_positions_notify
  AFTER INSERT OR UPDATE ON trip_positions
  FOR EACH ROW EXECUTE FUNCTION notify_trip_position_change();
