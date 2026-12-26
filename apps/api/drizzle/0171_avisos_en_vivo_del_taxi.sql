-- Avisos en vivo del taxi (ADR-298): cada cambio de una carrera y cada posición nueva de un
-- conductor se avisan con NOTIFY para que las instancias de la API los empujen por SSE sin que
-- las apps tengan que sondear. El aviso solo lleva ids y el estado, nunca coordenadas ni nombres.
CREATE OR REPLACE FUNCTION notify_taxi_ride_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'taxi_events',
    json_build_object(
      'k', 'ride',
      'id', NEW.id,
      'p', NEW.passenger_user_id,
      'd', NEW.driver_user_id,
      's', NEW.status,
      'o', CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END
    )::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER taxi_rides_notify
  AFTER INSERT OR UPDATE ON taxi_rides
  FOR EACH ROW EXECUTE FUNCTION notify_taxi_ride_change();--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_driver_presence_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'taxi_events',
    json_build_object('k', 'loc', 'u', NEW.user_id)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER driver_presence_notify
  AFTER UPDATE OF latitude, longitude ON driver_presence
  FOR EACH ROW EXECUTE FUNCTION notify_driver_presence_change();
