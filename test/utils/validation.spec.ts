import { CarOwnerSchema, MaintenanceRequestSchema, MaintenanceUpdateSchema, parseBody } from '../../lib/utils/validation';
import { MaintenanceType } from '../../lib/models/maintenance';

const maintenance = {
  name: 'Oil change',
  type: Object.values(MaintenanceType)[0],
  product: 'Synthetic 5W-30',
  odometer: 42000,
  carId: 'car-1',
  ownerId: 'owner-1',
};

describe('validation', () => {
  it('defaults intervalMonths to 6 when a maintenance is created', () => {
    expect(MaintenanceRequestSchema.parse(maintenance).intervalMonths).toBe(6);
  });

  it('leaves intervalMonths out of an update that does not send it', () => {
    expect(MaintenanceUpdateSchema.parse({ odometer: 43000 })).toEqual({ odometer: 43000 });
  });

  it('keeps intervalMonths when an update sends it', () => {
    expect(MaintenanceUpdateSchema.parse({ intervalMonths: 12 })).toEqual({ intervalMonths: 12 });
  });

  it('returns every validation error as "path: message"', () => {
    const result = parseBody(CarOwnerSchema, JSON.stringify({ firstName: '', lastName: 'Doe', email: 'nope' }));
    expect(result).toEqual({ error: 'firstName: First name is required, email: Invalid email address' });
  });

  it('rejects an empty body and invalid JSON', () => {
    expect(parseBody(CarOwnerSchema, null)).toEqual({ error: 'Request body cannot be empty' });
    expect(parseBody(CarOwnerSchema, '{')).toEqual({ error: 'Invalid JSON in request body' });
  });
});
