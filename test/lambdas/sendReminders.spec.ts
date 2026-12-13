import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { findRecord, scanTable } from '../../lib/services/dynamo';
import { handler } from '../../lib/lambdas/notifications/sendReminders';

jest.mock('@aws-sdk/client-ses', () => {
  const send = jest.fn().mockResolvedValue({});
  return {
    SESClient: jest.fn(() => ({ send })),
    SendEmailCommand: jest.fn((input) => input),
  };
});

jest.mock('../../lib/services/dynamo', () => ({
  scanTable: jest.fn(),
  findRecord: jest.fn(),
}));

const daysFromToday = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
};

const owner = {
  id: 'owner-1',
  firstName: 'Ana',
  lastName: 'Mora',
  email: 'ana@example.com',
  notificationPreferences: { emailEnabled: true, daysBeforeReminder: [7] },
};

const car = {
  licensePlate: 'ABC-123',
  make: 'Toyota',
  model: 'Hilux',
  year: 2022,
  color: 'white',
  fuel: 'diesel',
};

const maintenance = (nextMaintenance: string) => ({
  name: 'oil-change',
  type: 'engine',
  product: '5W-30',
  odometer: 45000,
  carId: 'ABC-123',
  ownerId: 'owner-1',
  intervalMonths: 6,
  currentMaintenance: nextMaintenance,
  nextMaintenance,
});

describe('sendReminders handler', () => {
  const sesSend = (SESClient as unknown as jest.Mock).mock.results[0]?.value.send as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.maintenanceTable = 'maintenances';
    process.env.carOwnersTable = 'carOwners';
    process.env.carsTable = 'cars';
    process.env.SES_FROM_EMAIL = 'noreply@example.com';
    (findRecord as jest.Mock).mockImplementation(async (table: string) =>
      table === 'carOwners' ? owner : table === 'cars' ? car : undefined,
    );
  });

  it('looks up the car by license plate and includes it in the email', async () => {
    (scanTable as jest.Mock).mockResolvedValue([maintenance(daysFromToday(7))]);

    const result = await handler();

    expect(result).toEqual({ sentCount: 1, skippedCount: 0, errorCount: 0 });
    expect(findRecord).toHaveBeenCalledWith('cars', 'licensePlate', 'ABC-123');
    const email = (SendEmailCommand as unknown as jest.Mock).mock.calls[0][0];
    expect(email.Destination.ToAddresses).toEqual(['ana@example.com']);
    expect(email.Message.Body.Html.Data).toContain('Toyota Hilux');
    expect(sesSend).toHaveBeenCalledTimes(1);
  });

  it('skips maintenances outside the owner reminder windows', async () => {
    (scanTable as jest.Mock).mockResolvedValue([maintenance(daysFromToday(20))]);

    const result = await handler();

    expect(result).toEqual({ sentCount: 0, skippedCount: 1, errorCount: 0 });
    expect(sesSend).not.toHaveBeenCalled();
  });

  it('sends an overdue reminder exactly 7 days after the due date', async () => {
    (scanTable as jest.Mock).mockResolvedValue([maintenance(daysFromToday(-7))]);

    const result = await handler();

    expect(result.sentCount).toBe(1);
    const email = (SendEmailCommand as unknown as jest.Mock).mock.calls[0][0];
    expect(email.Message.Subject.Data).toContain('Overdue');
  });
});
