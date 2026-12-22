// QA-118: valor digitado em pt-BR (com milhar) vira número; inválido não vira "sem teto".
import assert from 'node:assert/strict';
import { valorDigitado } from '../src/utils/valorDigitado.ts';

assert.equal(valorDigitado('10.000,00'), 10000);
assert.equal(valorDigitado('10.000'), 10000);
assert.equal(valorDigitado('2500,5'), 2500.5);
assert.equal(valorDigitado('10000.50'), 10000.5);
assert.equal(valorDigitado('  '), null);
assert.ok(Number.isNaN(valorDigitado('dez mil')));
assert.ok(Number.isNaN(valorDigitado('-5')));
console.log('valor digitado: ok');
