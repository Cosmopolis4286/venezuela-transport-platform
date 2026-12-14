import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { IsOptional, IsString, validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { DiffersFrom } from './differs-from.js';

class Pair {
  @IsString()
  from!: string;

  @IsOptional()
  @IsString()
  @DiffersFrom('from')
  to?: string;
}

const errors = (value: object) => validateSync(plainToInstance(Pair, value));

describe('DiffersFrom', () => {
  it('rejects the same value in both fields', () => {
    expect(errors({ from: 'a', to: 'a' })).toHaveLength(1);
  });
  it('accepts different values and an absent one', () => {
    expect(errors({ from: 'a', to: 'b' })).toHaveLength(0);
    expect(errors({ from: 'a' })).toHaveLength(0);
  });
});
