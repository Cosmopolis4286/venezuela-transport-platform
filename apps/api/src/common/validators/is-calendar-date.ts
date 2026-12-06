import { registerDecorator, type ValidationOptions } from 'class-validator';

/** `YYYY-MM-DD` that exists on the calendar (rejects `2026-02-30` and `2026-13-45`). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * A day as `YYYY-MM-DD` that really exists. A plain pattern lets `2026-13-45` through, which then
 * fails in the database as a 500; this answers 400 with the field named.
 */
export function IsCalendarDate(options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'isCalendarDate',
      target: object.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate: (value: unknown) => isCalendarDate(value),
        defaultMessage: (args) => `${args?.property ?? 'date'} must be a real date like 2026-10-31`,
      },
    });
}
