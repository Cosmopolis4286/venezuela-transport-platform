import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

/**
 * The value must differ from another property of the same object (origin and destination, the
 * new password and the old one). An absent value passes: pair it with `@IsOptional()` or the
 * type check on the field itself.
 */
export function DiffersFrom(other: string, options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'differsFrom',
      target: object.constructor,
      propertyName: propertyName as string,
      constraints: [other],
      options,
      validator: {
        validate: (value: unknown, args: ValidationArguments) => {
          const [name] = args.constraints as [string];
          const peer = (args.object as Record<string, unknown>)[name];
          return value === undefined || value === null || value !== peer;
        },
        defaultMessage: (args) =>
          `${args?.property ?? 'value'} must differ from ${String(args?.constraints[0])}`,
      },
    });
}
