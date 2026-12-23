import { getContractFormValidationError } from './contract-field-formatting';

describe('Electronic invoice email validation', () => {
  const recipient = 'faturas@example.com';
  const original = { faturaEletronica: true, emailFaturaEletronica: recipient };
  const missing = 'Indique o email para envio da fatura eletrónica.';
  const invalid = 'Indique um email válido para envio da fatura eletrónica.';

  it('requires an independent email on creation and activation', () => {
    expect(getContractFormValidationError({ faturaEletronica: true, email: 'contacto@example.com' })).toBe(missing);
    expect(getContractFormValidationError({ faturaEletronica: true }, { originalElectronicInvoice: { faturaEletronica: false } })).toBe(missing);
    expect(getContractFormValidationError(original)).toBeNull();
  });
  it('validates format and length and does not allow clearing an existing address while enabled', () => {
    expect(getContractFormValidationError({ faturaEletronica: true, emailFaturaEletronica: 'bad' })).toBe(invalid);
    expect(getContractFormValidationError({ faturaEletronica: true, emailFaturaEletronica: 'a'.repeat(250) + '@example.com' })).toBe(invalid);
    expect(getContractFormValidationError({ faturaEletronica: true, emailFaturaEletronica: '' }, { originalElectronicInvoice: original })).toBe(missing);
  });
  it('permits historical enabled contracts without an email and disabled electronic invoices', () => {
    const historical = { faturaEletronica: true, emailFaturaEletronica: '' };
    expect(getContractFormValidationError(historical, { originalElectronicInvoice: historical })).toBeNull();
    expect(getContractFormValidationError({ faturaEletronica: false, emailFaturaEletronica: '' }, { originalElectronicInvoice: original })).toBeNull();
    expect(getContractFormValidationError({})).toBeNull();
  });
});
