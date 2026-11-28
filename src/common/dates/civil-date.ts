import { registerDecorator, ValidationOptions } from 'class-validator';

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function IsCivilDate(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'isCivilDate',
      target: target.constructor,
      propertyName: propertyKey.toString(),
      options,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isCivilDate(value),
        defaultMessage: () =>
          'A data deve ser uma data civil válida (YYYY-MM-DD).',
      },
    });
  };
}
